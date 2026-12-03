package api

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/pod32g/omni-logging/internal/config"
	"github.com/pod32g/omni-logging/internal/web"
)

// TestOmniUIAssetsServed: the Omni UI bundle is served from the embedded UI,
// same-origin and with the right types. nosniff is on, so a stylesheet or
// script served under another type would be dropped by the browser, and the
// strict CSP (style-src 'self', script-src 'self') only admits same-origin files.
func TestOmniUIAssetsServed(t *testing.T) {
	srv, _ := newServer(t, config.Default())
	srv.ui = web.FS()
	for path, wantType := range map[string]string{
		"/omni-ui.css": "text/css",
		"/omni-ui.js":  "javascript",
	} {
		rr := httptest.NewRecorder()
		srv.Handler().ServeHTTP(rr, httptest.NewRequest(http.MethodGet, path, nil))
		if rr.Code != http.StatusOK {
			t.Fatalf("GET %s = %d, want 200", path, rr.Code)
		}
		if ct := rr.Header().Get("Content-Type"); !strings.Contains(ct, wantType) {
			t.Errorf("GET %s Content-Type = %q, want %s", path, ct, wantType)
		}
		if rr.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("GET %s is missing nosniff", path)
		}
		if rr.Header().Get("Content-Security-Policy") != contentSecurityPolicy {
			t.Errorf("GET %s does not carry the CSP", path)
		}
	}
}

// TestDocsPageUsesOmniUI: the API reference page takes Omni UI's tokens from
// the same bundle, linked before its own stylesheet, and defines no colours
// of its own.
func TestDocsPageUsesOmniUI(t *testing.T) {
	srv, _ := newServer(t, config.Default())
	rr := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rr, httptest.NewRequest(http.MethodGet, "/docs", nil))
	body := rr.Body.String()
	if !strings.Contains(body, `<html lang="en" data-tint="cobalt">`) {
		t.Error(`/docs must set data-tint="cobalt" on <html>`)
	}
	bundle, own := strings.Index(body, `href="/omni-ui.css?v=0.6.0"`), strings.Index(body, `href="/docs.css"`)
	if bundle < 0 || own < 0 || bundle > own {
		t.Error("/docs must link /omni-ui.css before /docs.css")
	}
	if m := regexp.MustCompile(`#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(`).FindString(string(docsCSS)); m != "" {
		t.Errorf("docs.css has a colour of its own (%s); use --omni-* tokens", m)
	}
	if !strings.Contains(string(docsCSS), "var(--omni-color-") {
		t.Error("docs.css does not read the Omni UI tokens")
	}
}
