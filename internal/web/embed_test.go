package web

import (
	"crypto/sha256"
	"fmt"
	"io"
	"io/fs"
	"regexp"
	"strings"
	"testing"
)

func readAsset(t *testing.T, name string) string {
	t.Helper()
	f, err := FS().Open(name)
	if err != nil {
		t.Fatalf("open %s: %v", name, err)
	}
	defer f.Close()
	b, err := io.ReadAll(f)
	if err != nil {
		t.Fatalf("read %s: %v", name, err)
	}
	return string(b)
}

// bundle returns the built JS and CSS. Their names carry a content hash, so the
// tests below find them rather than hard-coding a filename that changes on
// every UI edit.
func bundle(t *testing.T) (js, css string) {
	t.Helper()
	entries, err := fs.ReadDir(FS(), "assets")
	if err != nil {
		t.Fatalf("the UI bundle is missing — run `make ui`: %v", err)
	}
	for _, e := range entries {
		switch {
		case strings.HasSuffix(e.Name(), ".js") && js == "":
			js = readAsset(t, "assets/"+e.Name())
		case strings.HasSuffix(e.Name(), ".css") && css == "":
			css = readAsset(t, "assets/"+e.Name())
		}
	}
	if js == "" || css == "" {
		t.Fatal("the embedded bundle has no JS or no CSS — run `make ui`")
	}
	return js, css
}

// TestEmbeddedUIIsBuilt guards the mistake this layout makes easy: editing
// internal/web/ui/ and shipping the previous bundle. The built output is
// committed so `go build` needs no Node, which means a stale commit is
// invisible unless something checks.
func TestEmbeddedUIIsBuilt(t *testing.T) {
	html := readAsset(t, "index.html")
	if !strings.Contains(html, `<div id="root">`) {
		t.Error("index.html is not the built React shell")
	}
	if strings.Contains(html, "/src/main.tsx") {
		t.Error("index.html still points at the dev entry point; run `make ui`")
	}
	if !regexp.MustCompile(`assets/index-[A-Za-z0-9_-]+\.js`).MatchString(html) {
		t.Error("index.html does not reference a hashed JS bundle")
	}
	js, _ := bundle(t)
	if len(js) < 50_000 {
		t.Errorf("the JS bundle is implausibly small (%d bytes)", len(js))
	}
}

// TestNoThirdPartyAssetsAtRuntime: the UI is embedded in the binary and has to
// work air-gapped, so nothing may be fetched from a CDN or a font host.
func TestNoThirdPartyAssetsAtRuntime(t *testing.T) {
	html := readAsset(t, "index.html")
	for _, bad := range []string{
		"fonts.googleapis.com", "fonts.gstatic.com",
		"//cdn.", "//unpkg.com", "//cdnjs.", "//jsdelivr", "https://esm.sh",
	} {
		if strings.Contains(html, bad) {
			t.Errorf("index.html references %q", bad)
		}
	}
	// Every script/stylesheet reference must be relative.
	for _, m := range regexp.MustCompile(`(?:src|href)="([^"]+)"`).FindAllStringSubmatch(html, -1) {
		ref := m[1]
		if strings.HasPrefix(ref, "http://") || strings.HasPrefix(ref, "https://") || strings.HasPrefix(ref, "//") {
			t.Errorf("index.html loads an absolute asset URL %q", ref)
		}
	}
}

// TestOmniUIShell pins how the page takes Omni UI (omni-ui docs/ADOPTING.md):
// the cobalt tint and the operator profile on <html>, the bundle linked from
// <head> before the app's own stylesheet, and nothing inline.
//
// The operator profile is always dark (omni-ui ADR 0001 D6), so there is no
// theme choice: no data-theme and no pre-paint theme bootstrap. The server
// sends script-src 'self' and style-src 'self' with no 'unsafe-inline', so an
// inline script or style would be silently blocked.
func TestOmniUIShell(t *testing.T) {
	html := readAsset(t, "index.html")
	if !strings.Contains(html, `<html lang="en" data-tint="cobalt" data-profile="operator">`) {
		t.Error(`index.html must open with <html lang="en" data-tint="cobalt" data-profile="operator">`)
	}
	if strings.Contains(html, "data-theme") || strings.Contains(html, "theme-init.js") {
		t.Error("the operator profile is always dark; index.html must not set or bootstrap a theme")
	}
	head := html
	if i := strings.Index(html, "</head>"); i >= 0 {
		head = html[:i]
	}
	css := `href="./omni-ui.css?v=` + omniUIVersion + `"`
	js := `<script src="./omni-ui.js?v=` + omniUIVersion + `"></script>`
	if !strings.Contains(head, css) || !strings.Contains(head, js) {
		t.Errorf("<head> must link %s and %s (the version query must match the bundle)", css, js)
	}
	app := regexp.MustCompile(`href="\./assets/index-[A-Za-z0-9_-]+\.css"`).FindStringIndex(head)
	if app == nil || strings.Index(head, css) > app[0] {
		t.Error("omni-ui.css must be linked before the app stylesheet, so the app's classes override it")
	}
	for _, m := range regexp.MustCompile(`(?s)<script(?:\s[^>]*)?>(.*?)</script>`).FindAllStringSubmatch(html, -1) {
		if strings.TrimSpace(m[1]) != "" {
			t.Errorf("index.html contains an inline script, which the CSP blocks: %.60s", strings.TrimSpace(m[1]))
		}
	}
	if strings.Contains(html, "<style") || regexp.MustCompile(`\sstyle=`).MatchString(html) {
		t.Error("index.html contains inline style, which the CSP blocks")
	}
}

// TestProductCSSUsesOmniTokensOnly: the app's own stylesheet holds only layout
// Omni UI lacks, written with --omni-* semantic tokens. It defines no colours,
// no custom properties and no fonts of its own (omni-ui ADR 0003: system
// fonts; Inter and JetBrains Mono were named but never shipped).
func TestProductCSSUsesOmniTokensOnly(t *testing.T) {
	_, css := bundle(t)
	if n := strings.Count(css, "var(--omni-"); n < 100 {
		t.Fatalf("only %d --omni- token references found; the scan is not seeing the stylesheet", n)
	}
	for _, m := range regexp.MustCompile(`var\((--[a-z0-9-]+)`).FindAllStringSubmatch(css, -1) {
		if !strings.HasPrefix(m[1], "--omni-") {
			t.Errorf("the stylesheet reads %s; use an --omni-* token", m[1])
		}
	}
	if m := regexp.MustCompile(`[{;]\s*--[a-z0-9-]+\s*:`).FindString(css); m != "" {
		t.Errorf("the stylesheet defines a custom property (%s); tokens come from Omni UI only", m)
	}
	if m := regexp.MustCompile(`:\s*[^;{}]*(#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(|oklch\()`).FindString(css); m != "" {
		t.Errorf("the stylesheet has a colour of its own: %q", m)
	}
	for _, bad := range []string{"Inter", "JetBrains", "@font-face", "font-family:system-ui", "font-family:ui-monospace"} {
		if strings.Contains(css, bad) {
			t.Errorf("the stylesheet names a font (%q); use --omni-font-family-*", bad)
		}
	}
}

// TestThirdPartyLicencesShip: the bundle is minified, which strips the banner
// comments the MIT licences of React and uPlot require to travel with the code.
// The notices are emitted beside the bundle instead, so they must be embedded.
func TestThirdPartyLicencesShip(t *testing.T) {
	notices := readAsset(t, "THIRD-PARTY.txt")
	for _, want := range []string{"react", "uplot", "MIT", "Permission is hereby granted"} {
		if !strings.Contains(strings.ToLower(notices), strings.ToLower(want)) {
			t.Errorf("THIRD-PARTY.txt is missing %q", want)
		}
	}
}

// TestExportDoesNotLeakTokenInURL guards that exports send the admin token in a
// header and save from a Blob, rather than appending it to the URL where it
// would reach browser history, Referer headers and proxy access logs. The
// live-tail EventSource still legitimately uses ?token= — it cannot set headers.
func TestExportDoesNotLeakTokenInURL(t *testing.T) {
	js, _ := bundle(t)
	if !strings.Contains(js, "createObjectURL") {
		t.Error("the export path no longer saves via a Blob URL")
	}
	if regexp.MustCompile(`token=.{0,12}(export|format=)`).MatchString(js) {
		t.Error("an export URL appears to carry the admin token as a query parameter")
	}
}

// TestUIFunctionalityIsPresent is a coarse check that the views actually made it
// into the bundle — a build that silently dropped a route would still produce
// plausible-looking output.
func TestUIFunctionalityIsPresent(t *testing.T) {
	js, _ := bundle(t)
	for _, want := range []string{
		"/api/v1/search", "/api/v1/search/stats", "/api/v1/aggregate", "/api/v1/tail",
		"/api/v1/alerts", "/api/v1/alerts/channels", "/api/v1/config", "/api/v1/export",
		"Live tail", "Overview", "Command palette", "drag to zoom a time range",
	} {
		if !strings.Contains(js, want) {
			t.Errorf("the bundle is missing %q", want)
		}
	}
}

// Omni UI is the shared design system of the Omni products. Its bundle is
// copied in unedited from a release tag (omni-ui docs/ADOPTING.md): the
// product never patches it, and a later release replaces both files at once.
// The hashes are those of `git show 0.5.0:dist/omni-ui.css` and `…/omni-ui.js`.
const (
	omniUIVersion   = "0.5.0"
	omniUICSSSHA256 = "950d7ea3b902ce8164dc8b14482b70978e6967c828f74382f4dfc9f650c2b5d5"
	omniUIJSSHA256  = "b3a61ebf04c434014d72d5fd89a7bb8f418577093473f741775377217f4aef87"
)

// TestOmniUIBundleIsPinned: the Omni UI files ship beside the app bundle, at the
// dist root and outside Vite (public/ is copied as-is), byte for byte as released.
func TestOmniUIBundleIsPinned(t *testing.T) {
	for name, want := range map[string]string{"omni-ui.css": omniUICSSSHA256, "omni-ui.js": omniUIJSSHA256} {
		body := readAsset(t, name)
		if got := fmt.Sprintf("%x", sha256.Sum256([]byte(body))); got != want {
			t.Errorf("%s has sha256 %s, want %s (copy it unedited from the omni-ui %s tag)", name, got, want, omniUIVersion)
		}
		if !strings.Contains(body[:min(len(body), 200)], "Omni UI") || !strings.Contains(body[:min(len(body), 200)], " "+omniUIVersion+" ") {
			t.Errorf("%s does not carry the Omni UI %s release header", name, omniUIVersion)
		}
	}
}
