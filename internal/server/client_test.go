package server

import (
	"io/fs"
	"net/http"
	"path"
	"regexp"
	"strings"
	"testing"

	"github.com/rom/battleofbritain/internal/config"
	"github.com/rom/battleofbritain/web"
)

func readClient(t *testing.T, name string) string {
	t.Helper()
	b, err := fs.ReadFile(web.FS(), name)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

// The server and the browser client must agree on difficulties, themes,
// graphics levels and aircraft.
func TestClientServerAgree(t *testing.T) {
	settings, planes := readClient(t, "js/settings.js"), readClient(t, "js/data/planes.js")
	list := func(name string) string {
		m := regexp.MustCompile(`export const ` + name + ` = \[([^\]]*)\]`).FindStringSubmatch(settings)
		if m == nil {
			t.Fatalf("%s not found", name)
		}
		return strings.NewReplacer("'", "", " ", "").Replace(m[1])
	}
	if got := list("THEMES"); got != strings.Join(config.Themes, ",") {
		t.Errorf("themes: client %s, server %v", got, config.Themes)
	}
	if got := list("GRAPHICS"); got != strings.Join(config.GraphicsModes, ",") {
		t.Errorf("graphics: client %s, server %v", got, config.GraphicsModes)
	}
	for _, d := range config.Difficulties {
		if !strings.Contains(planes, "\n  "+d+": {") {
			t.Errorf("difficulty %q missing in planes.js", d)
		}
	}
	for _, m := range regexp.MustCompile(`(?m)^  ([a-z0-9]+): \{ side:`).FindAllStringSubmatch(planes, -1) {
		if !validPlane(m[1]) {
			t.Errorf("plane %q unknown to the server", m[1])
		}
	}
}

// Every file the page references is embedded.
func TestClientFilesEmbedded(t *testing.T) {
	idx := readClient(t, "index.html")
	for _, m := range regexp.MustCompile(`(?:src|href)="([^"#:]+)"`).FindAllStringSubmatch(idx, -1) {
		if _, err := fs.Stat(web.FS(), m[1]); err != nil {
			t.Errorf("index.html references missing %s", m[1])
		}
	}
	// static and dynamic imports, including the vendored three.js bundle
	imp := regexp.MustCompile(`(?:from |import\()'\./([a-z0-9/._-]+\.js)'`)
	seen := 0
	err := fs.WalkDir(web.FS(), "js", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(name, ".js") {
			return err
		}
		seen++
		src := readClient(t, name)
		for _, m := range imp.FindAllStringSubmatch(src, -1) {
			if _, err := fs.Stat(web.FS(), path.Join(path.Dir(name), m[1])); err != nil {
				t.Errorf("%s imports missing %s", name, m[1])
			}
		}
		// the CSP forbids eval and inline handlers
		for _, bad := range []string{"eval(", "new Function(", "innerHTML"} {
			if strings.Contains(src, bad) {
				t.Errorf("%s uses %s", name, bad)
			}
		}
		return nil
	})
	if err != nil || seen < 15 {
		t.Fatalf("walking js: %v (%d files)", err, seen)
	}
	if _, err := fs.Stat(web.FS(), "js/vendor/three.min.js"); err != nil {
		t.Errorf("three.js bundle missing: %v", err)
	}
}

func TestSubmitDetails(t *testing.T) {
	_, h := newTestServer(t, nil)
	tok := runToken(t, h, "normal", "campaign")
	for _, body := range []string{
		`{"token":"` + tok + `","name":"x","score":10,"mode":"campaign","mission":"b10","plane":"concorde","difficulty":"normal"}`,
		`{"token":"` + tok + `","name":"x","score":10,"mode":"campaign","mission":"../x","plane":"spitfire","difficulty":"normal"}`,
		`{"token":"` + tok + `","name":"x","score":10,"mode":"quick","mission":"b10","plane":"spitfire","difficulty":"normal"}`,
	} {
		if r := do(h, "POST", "/api/scores", body, nil); r.code != http.StatusBadRequest {
			t.Errorf("%s: got %d %s", body, r.code, r.body)
		}
	}
	ok := `{"token":"` + tok + `","name":"Ace","score":10,"mode":"campaign","mission":"b10","plane":"he111","kills":12,"cleared":true,"difficulty":"normal"}`
	r := do(h, "POST", "/api/scores", ok, nil)
	if r.code != 200 || !strings.Contains(r.body, `"plane":"he111"`) || !strings.Contains(r.body, `"cleared":true`) {
		t.Fatalf("valid submit: %d %s", r.code, r.body)
	}
	// the launcher reads the overall table
	r = do(h, "GET", "/api/scores?difficulty=all", "", nil)
	if r.code != 200 || !strings.Contains(r.body, `"entries":[{"name":"Ace"`) {
		t.Fatalf("all scores: %d %s", r.code, r.body)
	}
	if r = do(h, "GET", "/api/scores?difficulty=normal&mode=quick", "", nil); !strings.Contains(r.body, `"entries":[]`) {
		t.Errorf("campaign score in the quick table: %s", r.body)
	}
}
