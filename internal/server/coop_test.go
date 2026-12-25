package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/rom/battleofbritain/internal/config"
)

type pilot struct {
	t *testing.T
	c *websocket.Conn
}

func dial(t *testing.T, srv *httptest.Server, hello string) *pilot {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	c, _, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/api/coop", nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = c.CloseNow() })
	p := &pilot{t, c}
	p.send(hello)
	return p
}

func (p *pilot) send(s string) {
	p.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := p.c.Write(ctx, websocket.MessageText, []byte(s)); err != nil {
		p.t.Fatal(err)
	}
}

func (p *pilot) recv(kind string) map[string]any {
	p.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, b, err := p.c.Read(ctx)
	if err != nil {
		p.t.Fatalf("waiting for %s: %v", kind, err)
	}
	var m map[string]any
	if err := json.Unmarshal(b, &m); err != nil || m["t"] != kind {
		p.t.Fatalf("want %s, got %s", kind, b)
	}
	return m
}

func coopServer(t *testing.T, mod func(*config.Config)) *httptest.Server {
	_, h := newTestServer(t, mod)
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

func TestCoopRoom(t *testing.T) {
	srv := coopServer(t, func(c *config.Config) { c.Game.CoopMaxPlayers = 2 })
	host := dial(t, srv, `{"t":"create","name":"Anna"}`)
	room := host.recv("room")
	code, _ := room["code"].(string)
	if len(code) < 4 {
		t.Fatalf("room code %q", code)
	}
	guest := dial(t, srv, `{"t":"join","code":"`+code+`","name":"Bo"}`)
	gr := guest.recv("room")
	peer := host.recv("peer")
	if peer["name"] != "Bo" || gr["host"] != room["id"] {
		t.Fatalf("peer %v room %v", peer, gr)
	}
	// host to everybody, guest to the host only, with a sender the client cannot fake
	host.send(`{"t":"msg","d":{"k":"s"}}`)
	if m := guest.recv("msg"); m["from"] != room["id"] {
		t.Errorf("from %v", m["from"])
	}
	guest.send(`{"t":"msg","from":1234,"d":{"k":"i"}}`)
	if m := host.recv("msg"); m["from"] != gr["id"] {
		t.Errorf("forged sender: %v", m["from"])
	}
	if m := dial(t, srv, `{"t":"join","code":"`+code+`","name":"C"}`).recv("error"); m["error"] != "full" {
		t.Errorf("third pilot: %v", m)
	}
	if m := dial(t, srv, `{"t":"join","code":"ZZZZZ","name":"C"}`).recv("error"); m["error"] != "noroom" {
		t.Errorf("unknown room: %v", m)
	}
	// the room ends with its host
	_ = host.c.Close(websocket.StatusNormalClosure, "")
	guest.recv("left")
}

func TestCoopRefusals(t *testing.T) {
	srv := coopServer(t, func(c *config.Config) { c.Game.CoopMaxRooms = 1 })
	dial(t, srv, `{"t":"create","name":"A"}`).recv("room")
	if m := dial(t, srv, `{"t":"create","name":"B"}`).recv("error"); m["error"] != "busy" {
		t.Errorf("second room: %v", m)
	}
	if m := dial(t, srv, `{"t":"dance"}`).recv("error"); m["error"] != "protocol" {
		t.Errorf("bad hello: %v", m)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	c, res, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(srv.URL, "http")+"/api/coop", &websocket.DialOptions{HTTPHeader: http.Header{"Origin": {"https://evil.example"}}})
	if err == nil {
		_ = c.CloseNow()
		t.Fatal("cross-origin socket accepted")
	}
	if res == nil || res.StatusCode != http.StatusForbidden {
		t.Errorf("cross origin: %v", res)
	}
	off := coopServer(t, func(c *config.Config) { c.Game.Coop = false })
	if _, res, err := websocket.Dial(ctx, "ws"+strings.TrimPrefix(off.URL, "http")+"/api/coop", nil); err == nil || res == nil || res.StatusCode != http.StatusNotFound {
		t.Errorf("co-op off: %v %v", res, err)
	}
}
