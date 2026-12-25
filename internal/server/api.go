package server

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
	"unicode"

	"github.com/rom/battleofbritain/internal/config"
	"github.com/rom/battleofbritain/internal/scores"
)

var randRead = rand.Read

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// decode reads a size limited JSON body, rejecting unknown fields.
func (s *Server) decode(w http.ResponseWriter, r *http.Request, v any) bool {
	if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		writeError(w, http.StatusUnsupportedMediaType, "want application/json")
		return false
	}
	// Browsers always send Origin on cross-origin POSTs; refuse them
	// (defence in depth: the API has no cookies, so CSRF gains nothing).
	if o := r.Header.Get("Origin"); o != "" && !sameOrigin(o, r) {
		writeError(w, http.StatusForbidden, "cross-origin request")
		return false
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, s.cfg.Limits.MaxBodyBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(v); err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			writeError(w, http.StatusRequestEntityTooLarge, "body too large")
		} else {
			writeError(w, http.StatusBadRequest, "malformed JSON")
		}
		return false
	}
	if _, err := dec.Token(); err != io.EOF {
		writeError(w, http.StatusBadRequest, "trailing data")
		return false
	}
	return true
}

func sameOrigin(origin string, r *http.Request) bool {
	i := strings.Index(origin, "://")
	if i < 0 {
		return false
	}
	return strings.EqualFold(origin[i+3:], r.Host)
}

type clientConfig struct {
	Title             string   `json:"title"`
	Version           string   `json:"version"`
	Difficulties      []string `json:"difficulties"`
	DefaultDifficulty string   `json:"defaultDifficulty"`
	ScoresPerTable    int      `json:"scoresPerTable"`
	MaxNameLength     int      `json:"maxNameLength"`
	UnlockAll         bool     `json:"unlockAll"`
	TouchControls     string   `json:"touchControls"`
	Theme             string   `json:"theme"`
	Graphics          string   `json:"graphics"`
	Language          string   `json:"language"`
	Music             bool     `json:"music"`
	Sound             bool     `json:"sound"`
	DemoDelay         int      `json:"demoDelay"`
	Coop              bool     `json:"coop"`
	CoopMaxPlayers    int      `json:"coopMaxPlayers"`
}

func (s *Server) apiConfig(w http.ResponseWriter, r *http.Request) {
	g := s.cfg.Game
	writeJSON(w, http.StatusOK, clientConfig{
		Title: g.Title, Version: Version, Difficulties: config.Difficulties,
		DefaultDifficulty: g.DefaultDifficulty,
		ScoresPerTable:    g.ScoresPerTable, MaxNameLength: g.MaxNameLength,
		UnlockAll: g.UnlockAll, TouchControls: g.TouchControls,
		Theme: g.Theme, Graphics: g.Graphics, Language: g.Language,
		Music: g.Music, Sound: g.Sound, DemoDelay: g.DemoDelay,
		Coop: g.Coop, CoopMaxPlayers: g.CoopMaxPlayers,
	})
}

func difficultyIndex(d string) int {
	for i, x := range config.Difficulties {
		if x == d {
			return i
		}
	}
	return -1
}

func modeIndex(m string) int {
	for i, x := range config.Modes {
		if x == m {
			return i
		}
	}
	return -1
}

// ScoreKeys lists every high score table: one per difficulty and mode.
func ScoreKeys() []string {
	var keys []string
	for _, d := range config.Difficulties {
		for _, m := range config.Modes {
			keys = append(keys, scores.Key(d, m))
		}
	}
	return keys
}

func (s *Server) apiRun(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Difficulty string `json:"difficulty"`
		Mode       string `json:"mode"`
	}
	if !s.decode(w, r, &req) {
		return
	}
	d, m := difficultyIndex(req.Difficulty), modeIndex(req.Mode)
	if d < 0 || m < 0 {
		writeError(w, http.StatusBadRequest, "unknown difficulty or mode")
		return
	}
	tok, err := s.tokens.Issue(d, m)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "token")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"token": tok})
}

type scoresResponse struct {
	Difficulty string         `json:"difficulty"`
	Mode       string         `json:"mode"`
	Size       int            `json:"size"`
	Entries    []scores.Entry `json:"entries"`
}

// apiScores returns the best entries of one difficulty and mode; "all" (the
// default for both) merges tables.
func (s *Server) apiScores(w http.ResponseWriter, r *http.Request) {
	d, m := r.URL.Query().Get("difficulty"), r.URL.Query().Get("mode")
	if d == "" {
		d = "all"
	}
	if m == "" {
		m = "all"
	}
	if d != "all" && difficultyIndex(d) < 0 || m != "all" && modeIndex(m) < 0 {
		writeError(w, http.StatusBadRequest, "unknown difficulty or mode")
		return
	}
	var keys []string
	for _, x := range config.Difficulties {
		for _, y := range config.Modes {
			if (d == "all" || d == x) && (m == "all" || m == y) {
				keys = append(keys, scores.Key(x, y))
			}
		}
	}
	e := s.store.Merged(keys...)
	if len(e) > s.cfg.Game.ScoresPerTable {
		e = e[:s.cfg.Game.ScoresPerTable]
	}
	writeJSON(w, http.StatusOK, scoresResponse{Difficulty: d, Mode: m, Size: s.cfg.Game.ScoresPerTable, Entries: nonNil(e)})
}

func nonNil(e []scores.Entry) []scores.Entry {
	if e == nil {
		return []scores.Entry{}
	}
	return e
}

type submitRequest struct {
	Token      string `json:"token"`
	Name       string `json:"name"`
	Score      int    `json:"score"`
	Mode       string `json:"mode"`
	Mission    string `json:"mission"`
	Plane      string `json:"plane"`
	Kills      int    `json:"kills"`
	Cleared    bool   `json:"cleared"`
	Difficulty string `json:"difficulty"`
}

type submitResponse struct {
	Rank       int            `json:"rank"`
	Qualified  bool           `json:"qualified"`
	Difficulty string         `json:"difficulty"`
	Mode       string         `json:"mode"`
	Entries    []scores.Entry `json:"entries"`
}

func (s *Server) apiSubmit(w http.ResponseWriter, r *http.Request) {
	if !s.scoreRL.Allow(s.clientIP(r)) {
		w.Header().Set("Retry-After", "30")
		writeError(w, http.StatusTooManyRequests, "too many submissions")
		return
	}
	var req submitRequest
	if !s.decode(w, r, &req) {
		return
	}
	ti, err := s.tokens.Parse(req.Token)
	if err != nil {
		writeError(w, http.StatusForbidden, err.Error())
		return
	}
	d, m := difficultyIndex(req.Difficulty), modeIndex(req.Mode)
	if d < 0 || m < 0 || d != ti.difficulty || m != ti.mode {
		writeError(w, http.StatusBadRequest, "difficulty or mode does not match the run")
		return
	}
	elapsed := time.Since(ti.start)
	maxScore := int(elapsed.Seconds()*float64(s.cfg.Game.MaxScorePerSecond)) + 20000
	switch {
	case req.Score < 0 || req.Score > 100_000_000:
		writeError(w, http.StatusBadRequest, "invalid score")
		return
	case req.Score > maxScore:
		writeError(w, http.StatusUnprocessableEntity, "score is not plausible for the play time")
		return
	case req.Kills < 0 || req.Kills > 9999 || !validPlane(req.Plane) || !validID(req.Mission):
		writeError(w, http.StatusBadRequest, "invalid statistics")
		return
	}
	name, ok := cleanName(req.Name, s.cfg.Game.MaxNameLength)
	if !ok {
		writeError(w, http.StatusBadRequest, "invalid name")
		return
	}
	if err := s.tokens.Consume(ti); err != nil {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	key := scores.Key(req.Difficulty, req.Mode)
	resp := submitResponse{Difficulty: req.Difficulty, Mode: req.Mode}
	if s.store.Qualifies(key, req.Score) {
		rank, err := s.store.Add(scores.Entry{
			Name: name, Score: req.Score, Mode: req.Mode, Mission: req.Mission, Plane: req.Plane, Kills: req.Kills, Cleared: req.Cleared,
			Difficulty: req.Difficulty, Date: time.Now().UTC().Truncate(time.Second),
		})
		if err != nil {
			s.log.Error("saving high score", "err", err)
			writeError(w, http.StatusInternalServerError, "could not save the score")
			return
		}
		resp.Rank, resp.Qualified = rank, rank > 0
		if rank > 0 {
			s.log.Info("new high score", "name", name, "score", req.Score, "difficulty", req.Difficulty, "rank", rank)
		}
	}
	resp.Entries = nonNil(s.store.Table(key))
	writeJSON(w, http.StatusOK, resp)
}

// cleanName keeps letters, digits, marks and a few punctuation characters,
// collapses spaces and limits the length (in characters).
func cleanName(in string, max int) (string, bool) {
	var b strings.Builder
	space := false
	n := 0
	for _, r := range strings.TrimSpace(in) {
		switch {
		case unicode.IsSpace(r):
			space = true
			continue
		case unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.Is(unicode.Mn, r) || strings.ContainsRune("-_.'!", r):
		default:
			continue
		}
		if n >= max {
			break
		}
		if space && b.Len() > 0 {
			b.WriteRune(' ')
			n++
			if n >= max {
				break
			}
		}
		space = false
		b.WriteRune(r)
		n++
	}
	out := strings.TrimSpace(b.String())
	return out, out != ""
}

// Planes are the ids of the aircraft (web/js/data/planes.js; a test keeps
// both in step).
var Planes = []string{"spitfire", "hurricane", "bf109", "bf110", "he111", "ju87", "ju88", "do17"}

func validPlane(id string) bool {
	for _, f := range Planes {
		if f == id {
			return true
		}
	}
	return false
}

// validID accepts short ids such as "raf-05".
func validID(id string) bool {
	if id == "" || len(id) > 24 {
		return false
	}
	for _, c := range id {
		if !(c == '-' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9') {
			return false
		}
	}
	return true
}
