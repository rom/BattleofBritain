# Battle of Britain build helpers.
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
BIN     := bin/battleofbritain
GOFLAGS := -trimpath -buildvcs=false
LDFLAGS := -s -w -X github.com/rom/battleofbritain/internal/server.Version=$(VERSION)

# CGO must stay off: the sandbox uses syscall.AllThreadsSyscall, which only
# exists in cgo-free binaries. The result is a fully static executable.
export CGO_ENABLED=0

.PHONY: three all build test test-go test-js vet run certs install uninstall docker clean people

all: build

build:
	go build $(GOFLAGS) -ldflags '$(LDFLAGS)' -o $(BIN) ./cmd/battleofbritain

test: vet test-go test-js

vet:
	go vet ./...

test-go:
	go test ./...

test-js:
	node --test test/*.test.mjs

run: build
	$(BIN) -data-dir data -static-dir web -log-level debug

certs:
	scripts/gen-selfsigned.sh -d tls

install: build
	sudo scripts/install.sh -b $(BIN)

uninstall:
	sudo scripts/install.sh --uninstall

docker:
	docker build --build-arg VERSION=$(VERSION) -t battleofbritain:$(VERSION) .

# rebuild the vendored three.js bundle (needs Node.js and the npm registry)
three:
	scripts/build-three.sh

clean:
	rm -rf bin

# re-sculpt the characters in web/assets/people (needs Node.js)
people:
	node -e "import('./tools/characters/people.mjs').then(m=>console.log(Object.keys({...m.PEOPLE,...m.FIGURES}).join('\n')))" | xargs -P 4 -n 1 node tools/characters/bake.mjs
