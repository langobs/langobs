# LangObs — Convenience commands for development

.PHONY: install dev build test clean server dashboard demo build-dashboard build-server build-extension

install:
	cd dashboard && npm install
	cd server && pip install -e ".[dev]" --break-system-packages
	cd sdk-python && pip install -e ".[dev]" --break-system-packages
	cd sdk-typescript && npm install && npm run build
	cd mcp-server && pip install -e . --break-system-packages

dev:
	@echo "Starting LangObs development servers..."
	@echo "Dashboard: http://localhost:5173"
	@echo "Server API: http://localhost:8766"
	@echo "Server WS:  ws://localhost:8766/ws"
	cd server && uvicorn langobs_server.main:app --host 0.0.0.0 --port 8766 --reload &
	cd dashboard && npm run dev &
	wait

server:
	cd server && uvicorn langobs_server.main:app --host 0.0.0.0 --port 8766 --reload

dashboard:
	cd dashboard && npm run dev

demo:
	cd examples && python demo_multi_step.py

test:
	cd sdk-python && pytest
	cd server && pytest
	cd dashboard && npm test

build-dashboard:
	cd dashboard && npm run build
	rm -rf server/langobs_server/static
	cp -r dashboard/dist server/langobs_server/static

# Always build the dashboard SPA first so it gets bundled into the wheel.
# Never run `python -m build` in server/ without going through this target —
# a wheel built without the static/ dir will ship the `langobs` CLI with
# a broken (404) browser launch. See PUBLISH_GUIDE.md.
build-server: build-dashboard
	cd server && python3 -m build

build-extension:
	cd vscode-extension && npm install && npm run compile

clean:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name node_modules -exec rm -rf {} + 2>/dev/null || true
	find . -type d -name dist -exec rm -rf {} + 2>/dev/null || true
	rm -f server/langobs.db
