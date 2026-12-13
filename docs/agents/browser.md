# Giving the agent a browser

This is how an agent (or you) drives the app in a real browser and asks it
questions. It uses [agent-browser](https://github.com/vercel-labs/agent-browser),
a CLI with one command per action and an answer on stdout. The factory's
workflows install it; on your machine:

```bash
npm install -g agent-browser
agent-browser install
```

## Start the app

Use a throwaway database, never a real one:

```bash
(cd apps/api && DATABASE_PATH=/tmp/agent.db uv run uvicorn app.main:app --port 8000 > /tmp/api.log 2>&1 &)
(cd apps/web && API_URL=http://localhost:8000 npm run dev -- --port 3000 > /tmp/web.log 2>&1 &)
until curl -s localhost:8000/health >/dev/null; do sleep 1; done
until curl -s localhost:3000 >/dev/null; do sleep 1; done
```

Seed what the screen needs through the API, e.g.
`curl -s -X POST localhost:8000/notes -H 'content-type: application/json' -d '{"title":"Milk","body":"2 litres"}'`
(the routes are in apps/api/app/notes/router.py).

## Ask the page

A screenshot is pixels. To verify a change you need a yes or a no, so read the
DOM:

```bash
agent-browser open http://localhost:3000
agent-browser snapshot                 # the accessibility tree, with refs
agent-browser find label "Title" fill "Milk"
agent-browser find role button click --name "Add note"
agent-browser get text main
agent-browser get count 'a[href^="/notes/"]'
agent-browser errors                   # did anything break?
agent-browser console
agent-browser screenshot /tmp/evidence/after.png
agent-browser close
```

`agent-browser --help` lists the rest. **Ask the page, do not ask the person.**
A change you have not looked at is a change you are reporting on trust.

Screenshots are PR evidence: a before (taken before you change any code) and
an after, for any change that shows in the UI.

Stop the servers when you are done: `pkill -f uvicorn; pkill -f "next dev"`.
