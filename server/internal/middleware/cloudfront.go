package middleware

import (
	"net/http"

	"github.com/multica-ai/multica/server/internal/auth"
)

// ExpireCloudFrontCookies retires the old deployment-wide bearer cookies.
// It never replaces a missing cookie with another storage bypass credential.
func ExpireCloudFrontCookies(signer *auth.CloudFrontSigner) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		if signer == nil {
			return next
		}
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !SessionRenewed(r) {
				expiredCookies := signer.ExpiredCookies()
				for _, cookie := range expiredCookies {
					if _, err := r.Cookie(cookie.Name); err == nil {
						// Clear all three even if the browser only sent one.
						for _, expired := range expiredCookies {
							http.SetCookie(w, expired)
						}
						break
					}
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// cookielessClientPlatforms are X-Client-Platform values sent by first-party
// clients that never store cookies (server/internal/cli and
// server/internal/daemon). Browser-based clients (web, desktop, mobile) are
// intentionally absent: they rely on the CDN cookies to load attachments.
var cookielessClientPlatforms = map[string]struct{}{
	"cli":    {},
	"daemon": {},
}

// isCookielessClient reads the header directly rather than the
// ClientMetadata context value so the check does not depend on middleware
// ordering.
func isCookielessClient(r *http.Request) bool {
	_, ok := cookielessClientPlatforms[r.Header.Get(HeaderClientPlatform)]
	return ok
}
