# Stack Detector

Stack Detector is a fast Next.js utility that inspects a public website and reports likely technologies in use (frameworks, CMS, hosting, analytics, and more).

Built by [Reality Shifting Tech](https://realityshifting.tech).

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Production build

```bash
npm run build
npm run start
```

## API

`POST /api/analyze`

Request:

```json
{
  "url": "https://example.com"
}
```

Response:

```json
{
  "status": "success",
  "data": {
    "domain": "example.com",
    "url": "https://example.com/",
    "technologies": [
      { "name": "Next.js", "category": "Framework", "icon": "nextdotjs" }
    ],
    "scannedAt": "2026-02-07T00:00:00.000Z"
  }
}
```
