package server

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// Online co-op. The server is a relay: one pilot (the host) runs the
// simulation in the browser, the others send their own aircraft and receive
// snapshots. Rooms are named by a short code that the host passes on.
//
// Protocol, JSON text messages:
//
//	client -> server, first message:  {"t":"create","name":N} or {"t":"join","code":C,"name":N}
//	server -> client:                 {"t":"room","code":C,"id":ID,"host":HOSTID,"peers":[{"id","name"}]}
//	                                  {"t":"peer","id":ID,"name":N} / {"t":"left","id":ID}
//	                                  {"t":"error","error":REASON}
//	afterwards, both ways:            {"t":"msg","d":...}; the host may add "to":ID
//
// Messages of a guest go to the host only, messages of the host to every
// guest (or the one named in "to"), always with "from" set by the server.
// A room ends when its host leaves.
const (
	coopReadLimit  = 64 << 10
	coopQueue      = 64
	coopIdle       = 60 * time.Second
	coopWrite      = 10 * time.Second
	coopHello      = 15 * time.Second
	coopMsgsPerSec = 90
	coopPerIP      = 8
	codeAlphabet   = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	codeLen        = 5
)

type peer struct {
	id   int
	name string
	out  chan []byte
	stop context.CancelFunc
}

type room struct {
	code  string
	host  int
	next  int
	peers map[int]*peer
}

type hub struct {
	maxRooms, maxPeers int
	log                *slog.Logger
	ctx                context.Context
	close              context.CancelFunc

	mu    sync.Mutex
	rooms map[string]*room
	perIP map[string]int
}

func newHub(maxRooms, maxPeers int, log *slog.Logger) *hub {
	ctx, cancel := context.WithCancel(context.Background())
	return &hub{maxRooms: maxRooms, maxPeers: maxPeers, log: log, ctx: ctx, close: cancel,
		rooms: map[string]*room{}, perIP: map[string]int{}}
}

func newCode() (string, error) {
	b := make([]byte, codeLen)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	for i := range b {
		b[i] = codeAlphabet[int(b[i])%len(codeAlphabet)] // 32 letters: no bias
	}
	return string(b), nil
}

type peerInfo struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type coopMsg struct {
	T     string          `json:"t"`
	Code  string          `json:"code,omitempty"`
	Name  string          `json:"name,omitempty"`
	ID    int             `json:"id,omitempty"`
	Host  int             `json:"host,omitempty"`
	From  int             `json:"from,omitempty"`
	To    int             `json:"to,omitempty"`
	Error string          `json:"error,omitempty"`
	Peers []peerInfo      `json:"peers,omitempty"`
	D     json.RawMessage `json:"d,omitempty"`
}

func (m coopMsg) bytes() []byte { b, _ := json.Marshal(m); return b }

// send queues b without blocking. A peer that cannot keep up is dropped.
func (p *peer) send(b []byte) {
	select {
	case p.out <- b:
	default:
		p.stop()
	}
}

// enter creates or joins a room; reason is non-empty on failure.
func (h *hub) enter(first coopMsg, name string, stop context.CancelFunc) (*room, *peer, string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	p := &peer{name: name, out: make(chan []byte, coopQueue), stop: stop}
	var r *room
	switch first.T {
	case "create":
		if len(h.rooms) >= h.maxRooms {
			return nil, nil, "busy"
		}
		for i := 0; r == nil && i < 20; i++ {
			c, err := newCode()
			if err != nil {
				return nil, nil, "internal"
			}
			if h.rooms[c] == nil {
				r = &room{code: c, host: 1, next: 1, peers: map[int]*peer{}}
			}
		}
		if r == nil {
			return nil, nil, "internal"
		}
		h.rooms[r.code] = r
	case "join":
		if r = h.rooms[first.Code]; r == nil {
			return nil, nil, "noroom"
		}
		if len(r.peers) >= h.maxPeers {
			return nil, nil, "full"
		}
	default:
		return nil, nil, "protocol"
	}
	p.id = r.next
	r.next++
	hello := coopMsg{T: "room", Code: r.code, ID: p.id, Host: r.host}
	for _, q := range r.peers {
		hello.Peers = append(hello.Peers, peerInfo{q.id, q.name})
		q.send(coopMsg{T: "peer", ID: p.id, Name: p.name}.bytes())
	}
	p.send(hello.bytes())
	r.peers[p.id] = p
	return r, p, ""
}

func (h *hub) leave(r *room, p *peer) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(r.peers, p.id)
	if p.id == r.host {
		delete(h.rooms, r.code)
	}
	for _, q := range r.peers {
		q.send(coopMsg{T: "left", ID: p.id}.bytes())
	}
}

func (h *hub) relay(r *room, p *peer, m coopMsg) {
	out := coopMsg{T: "msg", From: p.id, D: m.D}.bytes()
	h.mu.Lock()
	defer h.mu.Unlock()
	if p.id != r.host {
		if q := r.peers[r.host]; q != nil {
			q.send(out)
		}
		return
	}
	for id, q := range r.peers {
		if id != p.id && (m.To == 0 || m.To == id) {
			q.send(out)
		}
	}
}

func (s *Server) apiCoop(w http.ResponseWriter, r *http.Request) {
	h, ip := s.coop, s.clientIP(r)
	h.mu.Lock()
	busy := h.perIP[ip] >= coopPerIP
	if !busy {
		h.perIP[ip]++
	}
	h.mu.Unlock()
	if busy {
		writeError(w, http.StatusTooManyRequests, "too many connections")
		return
	}
	defer func() {
		h.mu.Lock()
		if h.perIP[ip]--; h.perIP[ip] <= 0 {
			delete(h.perIP, ip)
		}
		h.mu.Unlock()
	}()

	// Accept refuses cross-origin handshakes (Origin must match Host).
	c, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(coopReadLimit)
	ctx, cancel := context.WithCancel(h.ctx)
	defer cancel()

	read := func(d time.Duration) (coopMsg, bool) {
		rctx, done := context.WithTimeout(ctx, d)
		defer done()
		var m coopMsg
		typ, b, err := c.Read(rctx)
		if err != nil || typ != websocket.MessageText || json.Unmarshal(b, &m) != nil {
			return m, false
		}
		return m, true
	}
	write := func(b []byte) error {
		wctx, done := context.WithTimeout(ctx, coopWrite)
		defer done()
		return c.Write(wctx, websocket.MessageText, b)
	}

	first, ok := read(coopHello)
	if !ok {
		return
	}
	name, ok := cleanName(first.Name, s.cfg.Game.MaxNameLength)
	if !ok {
		name = "Pilot"
	}
	rm, p, reason := h.enter(first, name, cancel)
	if reason != "" {
		_ = write(coopMsg{T: "error", Error: reason}.bytes())
		_ = c.Close(websocket.StatusNormalClosure, reason)
		return
	}
	defer h.leave(rm, p)

	go func() {
		defer cancel()
		for {
			select {
			case <-ctx.Done():
				return
			case b := <-p.out:
				if write(b) != nil {
					return
				}
			}
		}
	}()

	rate := newLimiter(coopMsgsPerSec * 60)
	rate.cap = coopMsgsPerSec * 2
	for {
		m, ok := read(coopIdle)
		if !ok {
			return
		}
		switch {
		case !rate.Allow("") || m.T != "msg": // "ping" and floods are dropped
		default:
			h.relay(rm, p, m)
		}
	}
}
