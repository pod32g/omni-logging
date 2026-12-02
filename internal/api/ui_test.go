package api

import (
	"net/http"
	"net/http/httptest"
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
