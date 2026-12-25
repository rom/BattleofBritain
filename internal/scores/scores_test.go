package scores

import (
	"path/filepath"
	"testing"
	"time"
)

var keys = []string{Key("easy", "quick"), Key("normal", "quick"), Key("normal", "campaign")}

func TestAddRankPersist(t *testing.T) {
	p := filepath.Join(t.TempDir(), "scores.json")
	s, err := Open(p, 3, keys)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC().Truncate(time.Second)
	for i, sc := range []int{100, 300, 200, 50} {
		r, err := s.Add(Entry{Name: "p", Score: sc, Difficulty: "normal", Mode: "quick", Date: now.Add(time.Duration(i) * time.Second)})
		if err != nil {
			t.Fatal(err)
		}
		want := []int{1, 1, 2, 0}[i]
		if r != want {
			t.Errorf("score %d: rank %d want %d", sc, r, want)
		}
	}
	if s.Qualifies("normal/quick", 100) || !s.Qualifies("normal/quick", 101) || !s.Qualifies("easy/quick", 1) {
		t.Error("Qualifies wrong")
	}
	if _, err := s.Add(Entry{Score: 1, Difficulty: "bogus", Mode: "quick"}); err == nil {
		t.Error("bogus difficulty accepted")
	}
	s2, err := Open(p, 3, keys)
	if err != nil {
		t.Fatal(err)
	}
	got := s2.Table("normal/quick")
	if len(got) != 3 || got[0].Score != 300 || got[2].Score != 100 {
		t.Fatalf("reloaded %+v", got)
	}
	if len(s2.Merged(keys...)) != 3 {
		t.Fatal("Merged")
	}
}
