// Package web holds the browser client, embedded into the server binary.
package web

import (
	"embed"
	"io/fs"
)

//go:embed index.html favicon.svg manifest.webmanifest css js icons assets fonts
var files embed.FS

// FS returns the client files.
func FS() fs.FS { return files }
