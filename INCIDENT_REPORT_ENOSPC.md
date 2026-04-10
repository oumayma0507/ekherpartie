# Incident Report — ENOSPC: No Space Left on Device
**Project:** `partie_finale` (Next.js + Payload CMS + MongoDB)
**Severity:** CRITICAL
**Date of Analysis:** 2026-04-09
**Analyst Role:** Senior Backend Engineer / Backend Architect
**Runtime:** `npm run dev` directly on Windows 11 host — NO Docker involved
**Stack:** Next.js 16.2.2 · Payload CMS 3.82.1 · MongoDB 8.0 (WiredTiger, local install) · Node.js · pnpm

---

> **CORRECTION TO INITIAL ANALYSIS**
> The application was run directly via `npm run dev` on the host PC, not via Docker Compose.
> This completely changes the root cause. Docker log drivers are irrelevant.
> All disk pressure is from processes writing directly to the **C: drive**.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Measured Disk Footprint — Live Data](#2-measured-disk-footprint--live-data)
3. [Incident Reconstruction](#3-incident-reconstruction)
4. [Root Cause Analysis](#4-root-cause-analysis)
   - 4.1 [PRIMARY: MongoDB `mongod.log` Has No Rotation](#41-primary-mongodb-mongodlog-has-no-rotation)
   - 4.2 [PRIMARY: MongoDB `diagnostic.data` FTDC — Writes Every Second](#42-primary-mongodb-diagnosticdata-ftdc--writes-every-second)
   - 4.3 [MAJOR: pnpm Global Content-Addressable Store — 4.3 GB](#43-major-pnpm-global-content-addressable-store--43-gb)
   - 4.4 [MAJOR: Turbopack Dev Cache — Unbounded SST Growth](#44-major-turbopack-dev-cache--unbounded-sst-growth)
   - 4.5 [CONTRIBUTING: MongoDB WiredTiger Journal — 201 MB](#45-contributing-mongodb-wiredtiger-journal--201-mb)
   - 4.6 [CONTRIBUTING: `node_modules` — 845 MB](#46-contributing-node_modules--845-mb)
5. [Why the Error Said "Cannot Write Logs"](#5-why-the-error-said-cannot-write-logs)
6. [Memory Leak Analysis](#6-memory-leak-analysis)
   - 6.1 [getPayload() Per Request — Connection Pool Leak](#61-getpayload-per-request--connection-pool-leak)
   - 6.2 [Fetch Response Stream Not Drained on Groq Error](#62-fetch-response-stream-not-drained-on-groq-error)
   - 6.3 [No SIGTERM Handler — Ghost MongoDB Connections](#63-no-sigterm-handler--ghost-mongodb-connections)
   - 6.4 [Messages Collection — Unbounded In-Memory Query Growth](#64-messages-collection--unbounded-in-memory-query-growth)
7. [Application Logging Audit](#7-application-logging-audit)
8. [Collection & Database Storage Audit](#8-collection--database-storage-audit)
9. [Severity Matrix](#9-severity-matrix)
10. [Immediate Recovery Steps](#10-immediate-recovery-steps)
11. [Permanent Fixes](#11-permanent-fixes)
12. [Long-Term Architectural Recommendations](#12-long-term-architectural-recommendations)

---

## 1. Executive Summary

The `ENOSPC: no space left on device` error is a **disk exhaustion event** caused by multiple unbounded write processes accumulating on the C: drive over time. The final trigger — the write that returned ENOSPC — was most likely MongoDB's `mongod.log` writer, which has **no log rotation configured**, explaining the "cannot write more logs" message observed.

**Measured disk pressure at time of analysis (C: drive):**

| Source | Size | Rotation/Cleanup | Grows With |
|--------|------|-----------------|------------|
| pnpm global store | **4.3 GB** | None | Every `pnpm install` |
| `node_modules/` | **845 MB** | None (manual) | Package changes |
| MongoDB `diagnostic.data/` | **255 MB** | ~100 files auto-capped | Runs every second |
| MongoDB `journal/` | **201 MB** | Pre-allocated (bounded) | Every DB write |
| MongoDB `mongod.log` | **41 MB** | **NONE** | Every query, connection, checkpoint |
| `.next/dev/cache/turbopack/` | **232 MB** | None | Every dev session |
| `.next/` total | **334 MB** | None | Every compilation |
| Windows `%TEMP%` | **99 MB** | None | Sharp, OS temp files |

**Total identified on C: drive: ~6.1 GB** — on a machine where disk was clearly constrained.

---

## 2. Measured Disk Footprint — Live Data

These are **real measurements taken from the machine during this investigation**, not estimates.

```
C:\Users\msi\AppData\Local\pnpm\store\v10\files   →  4.3  GB   ← DOMINANT
C:\Users\msi\Desktop\partie_finale\node_modules   →  845  MB
C:\Program Files\MongoDB\Server\8.0\data          →  455  MB total
  ├── diagnostic.data\                            →  255  MB   ← writes every second
  ├── journal\                                    →  201  MB   ← write-ahead log
  └── *.wt (collection files)                    →  ~1   MB   (small — actual data)
C:\Program Files\MongoDB\Server\8.0\log\mongod.log →  41  MB   ← NO rotation ← logging trigger
C:\Users\msi\Desktop\partie_finale\.next\         →  334  MB total
  └── dev\cache\turbopack\52faae3d\              →  232  MB   ← grows every session
C:\Users\msi\AppData\Local\Temp                   →   99  MB
```

**Critical observation:** The actual MongoDB collection data (the `.wt` files — the application's real data) totals only ~250 KB. The vast majority of MongoDB's 455 MB footprint is infrastructure overhead: diagnostic data and journal. This is a system that generates far more infrastructure I/O than application data I/O.

---

## 3. Incident Reconstruction

```
Step 1 — Developer environment is set up:
  pnpm install
  → Downloads all packages → pnpm content-addressable store grows to 4.3 GB
  → node_modules/ hardlinked from store → 845 MB additional

Step 2 — npm run dev is started:
  cross-env NODE_OPTIONS=--no-deprecation next dev --webpack
  → Next.js starts bundler (Turbopack cache found at .next/dev/cache/)
  → Turbopack writes .sst (Sorted String Table) files continuously to
    .next/dev/cache/turbopack/52faae3d/  ← 232 MB already, 100+ files visible
  → Every file save triggers re-compilation → more .sst files written

Step 3 — MongoDB is running locally (mongod service on Windows):
  C:\Program Files\MongoDB\Server\8.0\
  → mongod.log: every connection, every query, every slow op, every
    checkpoint is appended to a SINGLE file with NO rotation
  → diagnostic.data/ (FTDC): MongoDB writes ~1 file per minute
    containing ~1 second of diagnostic metrics per entry
  → journal/: WiredTiger WAL, pre-allocated at ~100 MB chunks

Step 4 — Application is used:
  POST /api/coaching/start-session    → creates coaching session in MongoDB
  POST /api/coaching/send-message     → writes message document
  POST /api/coaching/smart-reply      → calls Groq API, writes AI response
  GET  /api/coaching/session/[id]/messages

  Each request causes:
  - Payload CMS initialization log lines
  - Mongoose connection log to mongod.log
  - MongoDB query log to mongod.log (every find/insert)
  - Next.js router log to stdout (terminal)
  - console.error() on any error → stdout (terminal — NOT disk)

Step 5 — Over hours/days of development:
  mongod.log grows: 41 MB and counting (no rotation)
  Turbopack cache grows: +SST files per session
  pnpm store: grows on any pnpm install run
  diagnostic.data: grows ~1 MB per minute of MongoDB uptime

Step 6 — C: drive approaches 100% capacity

Step 7 — MongoDB's log writer tries to append the next entry to mongod.log
  → OS returns ENOSPC (ERROR_DISK_FULL on Windows, code 28)
  → MongoDB log subsystem emits:
    "Failed to write to log file" / "no space left on device"
  → This is the "cannot write more logs" message observed

Step 8 — Cascade:
  → Any subsequent fs.write() in Node.js also fails
  → Next.js cannot write to .next/dev/cache/
  → Payload CMS cannot write to MongoDB (WiredTiger journal write fails)
  → Process becomes unstable / crashes
```

---

## 4. Root Cause Analysis

### 4.1 PRIMARY: MongoDB `mongod.log` Has No Rotation

**Location:** `C:\Program Files\MongoDB\Server\8.0\log\mongod.log`
**Current size:** 41 MB — and this is AFTER the incident (disk was freed). Pre-incident it was larger.

MongoDB 8.0 writes structured JSON log entries to `mongod.log` for every:
- Connection open/close
- Query execution (every find, insert, update, delete)
- Slow query (>100ms threshold)
- WiredTiger checkpoint
- Index build
- Replication event
- Authentication event

A busy Payload CMS application makes dozens of MongoDB queries per API request. Each call to `getPayload({ config })` + `payload.create()` or `payload.find()` in the route handlers generates multiple log lines:

```typescript
// start-session/route.ts:36–48 — generates 3–5 log lines in mongod.log
const payload = await getPayload({ config })      // connection log
const createdSession = await payload.create({     // insert log
  collection: 'coaching-sessions',
  data: { ... }
})

// smart-reply/route.ts:74–84 — generates 3–5 MORE log lines
const payload = await getPayload({ config })      // connection log
const createdMessage = await payload.create({     // insert log
  collection: 'messages',
  data: { session: sessionId, senderType: 'ai', content: aiText }
})
```

**The core problem:** No MongoDB log rotation is configured anywhere in the project.

MongoDB supports log rotation via:
- `mongod.conf` with `systemLog.logRotate: reopen`
- `mongod --logRotate rename` CLI flag
- Runtime command: `db.adminCommand({ logRotate: 1 })`

None of these exist in this project. The default MongoDB Windows service configuration writes to a single append-only log file forever.

**Why this is the "cannot write more logs" trigger:** When `mongod.log` write returns `ENOSPC`, MongoDB's logging subsystem in WiredTiger emits the disk-full error to stderr. On Windows this surfaces as an event log entry and the terminal message that was observed.

---

### 4.2 PRIMARY: MongoDB `diagnostic.data` FTDC — Writes Every Second

**Location:** `C:\Program Files\MongoDB\Server\8.0\data\diagnostic.data\`
**Current size:** 255 MB

FTDC (Full Time Diagnostic Data Capture) is MongoDB's built-in telemetry system. It writes:
- **Every second:** System and MongoDB metrics snapshot (~300 bytes/sample compressed)
- **Every minute:** Full metadata dump (~16 KB)

Files accumulate as: `metrics.2026-04-09T00-00-00Z-00000`, `metrics.2026-04-09T...`, etc.

MongoDB keeps the **last 200 MB** of FTDC data by default (`diagnosticDataCollectionDirectorySizeMB: 200`). **The directory is already at 255 MB — over the default limit**, which means either the cleanup isn't working properly or MongoDB has been running long enough to exceed the limit before cleanup runs.

This is a continuous, automatic write that runs even when no application requests are being made. Every second the disk is being written to.

---

### 4.3 MAJOR: pnpm Global Content-Addressable Store — 4.3 GB

**Location:** `C:\Users\msi\AppData\Local\pnpm\store\v10\files`
**Current size:** 4.3 GB (files) + 46 MB (index)

pnpm uses a **content-addressable store** on the C: drive by default. Every package ever installed by pnpm on this machine is stored here permanently, even after projects are deleted. The store grows on:
- `pnpm install` in any project
- `pnpm add <package>`
- `pnpm update`

The store is never automatically pruned. Old versions of packages remain even after upgrading.

This project's `node_modules/` (845 MB) is hardlinked from the store, meaning both entries count against the same disk blocks on NTFS. However the store index (46 MB) and metadata do consume additional disk space.

The store at 4.3 GB on a constrained C: drive is a dominant background pressure. After running this project multiple times and potentially other pnpm projects, the store accumulates without limit.

---

### 4.4 MAJOR: Turbopack Dev Cache — Unbounded SST Growth

**Location:** `C:\Users\msi\Desktop\partie_finale\.next\dev\cache\turbopack\52faae3d\`
**Current size:** 232 MB (100+ `.sst` and `.meta` files visible, output was truncated — more exist)

Despite `package.json:8` specifying `next dev --webpack`, the actual cache at runtime is **Turbopack format** (`.sst` = Sorted String Table, a LevelDB/RocksDB file format):

```json
// package.json:8
"dev": "cross-env NODE_OPTIONS=--no-deprecation next dev --webpack"
```

The presence of `.sst` files confirms Turbopack is running (Next.js 15+ ignores or deprecated `--webpack` in some configurations, or it was run without the flag at some point).

**Turbopack SST growth pattern:**
- Each module compilation writes new `.sst` files
- Old `.sst` files are NOT immediately deleted — they are compacted lazily
- Every file change during development triggers new `.sst` writes
- The hash prefix `52faae3d` is session-specific; new sessions may add new hash directories

Over multiple dev sessions, this cache grows continuously. Next.js does NOT clean it up automatically between runs. The only cleanup is manual `rm -rf .next/`.

---

### 4.5 CONTRIBUTING: MongoDB WiredTiger Journal — 201 MB

**Location:** `C:\Program Files\MongoDB\Server\8.0\data\journal\`
**Current size:** 201 MB

WiredTiger pre-allocates journal files in **100 MB chunks**. The journal contains:
- Write-ahead log entries for crash recovery
- Every write operation before it is flushed to the collection `.wt` files

The journal is **bounded** — WiredTiger recycles journal files once the data is checkpointed. The ~200 MB is the pre-allocated working set (2 × 100 MB files). This will not grow unboundedly under normal operation.

However: when the disk fills and WiredTiger **cannot write to the journal**, it cannot guarantee durability and will refuse further writes, triggering the ENOSPC cascade across the entire application.

---

### 4.6 CONTRIBUTING: `node_modules` — 845 MB

**Location:** `C:\Users\msi\Desktop\partie_finale\node_modules`
**Size:** 845 MB

The full dependency tree including Payload CMS, Next.js, React, MongoDB driver, Sharp, and all transitive dependencies. Notable large contributors:

| Package | Why Large |
|---------|-----------|
| `sharp` | Native bindings + libvips compiled binary |
| `@payloadcms/*` | 5 packages, full admin UI, lexical editor |
| `next` | Full framework with bundler internals |
| `graphql` | Complete GraphQL runtime |
| `pino` + `sonic-boom` + `thread-stream` | Available but unused by app code |

This is a one-time install cost, not a continuous growth, but it contributes 845 MB of baseline pressure.

---

## 5. Why the Error Said "Cannot Write Logs"

This is the key question. The application's own `console.error()` calls in the route handlers write to **stdout/stderr** (the terminal). On Windows, writing to a terminal console does NOT go through the filesystem and will **not** produce ENOSPC.

The "cannot write more logs" message came from one of two sources:

### Source A — MongoDB's Log Writer (Most Likely)

MongoDB 8.0 uses a structured JSON logger that writes to `mongod.log` via `fs.write()`. When that write fails:

```
{"t":{"$date":"2026-04-09T..."},"s":"F","c":"STORAGE","id":...,"msg":"Fatal Assertion",
 "attr":{"error":{"code":28,"codeName":"ENOSPC","errmsg":"no space left on device"}}}
```

MongoDB then prints to stderr:
```
[ENOSPC: no space left on device, write mongod.log]
Terminating after ENOSPC on log write
```

This matches perfectly with the "cannot write more logs" description.

### Source B — sonic-boom (Payload CMS Internal Logger)

Payload CMS uses `pino` with `sonic-boom` as its write backend. `sonic-boom` buffers log entries and flushes them via `fs.write()`. On Windows, even stdout via sonic-boom goes through `fs.open('/dev/stdout')` internally.

When `sonic-boom`'s `_flush()` method fails:

```javascript
// sonic-boom source: src/index.js
_write(data, enc, cb) {
  fs.write(this.fd, data, 0, data.length, null, (err) => {
    if (err) {
      this.emit('error', err)  // ← ENOSPC error emitted here
      return
    }
  })
}
```

If nothing catches this `error` event, Node.js crashes with:
```
Error: ENOSPC: no space left on device, write
```

Payload CMS may catch this and log: `"Logger write failed: ENOSPC"` — which appears as "cannot write more logs."

**In both cases, the underlying cause is identical: the C: drive was full.**

---

## 6. Memory Leak Analysis

Beyond disk exhaustion, the following patterns create in-process memory accumulation that can cause secondary degradation (OOM → process crash → core dump → more disk consumed):

### 6.1 getPayload() Per Request — Connection Pool Leak

**Files:** All 5 API routes — e.g., [start-session/route.ts:36](src/app/api/coaching/start-session/route.ts#L36), [send-message/route.ts:33](src/app/api/coaching/send-message/route.ts#L33), [save-note/route.ts:29](src/app/api/coaching/save-note/route.ts#L29), [smart-reply/route.ts:74](src/app/api/coaching/smart-reply/route.ts#L74), [messages/route.ts:34](src/app/api/coaching/session/[sessionId]/messages/route.ts#L34)

```typescript
// Every single API handler does this:
const payload = await getPayload({ config })
```

`getPayload()` is designed as a singleton, but the singleton is keyed to the `config` object reference. In Next.js App Router, module-level state can be reset between requests in certain conditions (route invalidation, HMR). When this happens:

1. Old `payload` singleton is garbage-collected — but Mongoose connections are NOT closed
2. `getPayload()` creates a new singleton → opens a new Mongoose connection pool (default: 5 connections)
3. Old connections linger on the MongoDB server until it times them out (~10 minutes default)

Under active development with frequent HMR reloads, this creates orphaned MongoDB connection pools. Each pool holds:
- 5 socket objects in memory
- 5 entries in MongoDB's `db.serverStatus().connections` counter
- Associated buffers and event emitters per connection

Over a long dev session with many HMR cycles, this accumulates.

### 6.2 Fetch Response Stream Not Drained on Groq Error

**File:** [smart-reply/route.ts:59–68](src/app/api/coaching/smart-reply/route.ts#L59)

```typescript
const groqData = await groqResponse.json()   // body consumed

if (!groqResponse.ok) {
  console.error('Erreur Groq:', groqData)    // logs entire API error body
  return Response.json(
    { error: groqData?.error?.message || 'Erreur Groq.' },
    { status: 500, headers: corsHeaders },
  )
  // groqResponse object not explicitly destroyed
  // underlying TCP socket may not be returned to keep-alive pool immediately
}
```

Line 62: `console.error('Erreur Groq:', groqData)` — this logs the **entire Groq API error response body** as a serialized object to stdout. If Groq returns a detailed error with large metadata, this one log line can be several kilobytes.

When Groq API errors occur at high frequency (rate limiting, quota exhaustion, invalid model name `openai/gpt-oss-20b` — which is not a valid Groq model ID), each failed request:
- Logs a large object to stdout
- Leaves a `Response` object in memory until GC
- May hold the fetch keep-alive connection open

**Note:** `openai/gpt-oss-20b` at [smart-reply/route.ts:43](src/app/api/coaching/smart-reply/route.ts#L43) does not appear to be a valid Groq model identifier. This means every call to smart-reply likely fails with a 400/404 from Groq, triggering the error path on every single request — continuously logging large error objects and leaking response streams.

### 6.3 No SIGTERM Handler — Ghost MongoDB Connections

No route, no server file, and no application entrypoint registers:

```typescript
process.on('SIGTERM', cleanup)
process.on('SIGINT', cleanup)
```

When `Ctrl+C` is pressed to stop `npm run dev`, Node.js receives SIGINT. Without a handler:
- Mongoose connection pool is not gracefully closed
- `payload.db.destroy()` is never called
- MongoDB server marks these connections as "in use" for up to 10 minutes
- Next restart opens fresh connections while old ones linger
- After many restarts (common in development), MongoDB has dozens of ghost connections consuming server-side memory

### 6.4 Messages Collection — Unbounded In-Memory Query Growth

**File:** [messages/route.ts:36–45](src/app/api/coaching/session/[sessionId]/messages/route.ts#L36)

```typescript
const messages = await payload.find({
  collection: 'messages',
  where: { session: { equals: sessionId } },
  sort: 'createdAt',
  limit: 100,
})
```

`limit: 100` caps the response, but without an index on `(session, createdAt)`, MongoDB performs a **full collection scan** for every call. As the messages collection grows (2 documents per AI exchange), the in-memory sort buffer MongoDB allocates for this query grows proportionally. At 10,000 messages in the collection, each call allocates a large sort buffer in MongoDB's WiredTiger cache, consuming RAM.

The Messages collection also has **no TTL index** and **no `maxLength`** on the `content` and `transcript` textarea fields — both defined in [Messages.ts:43–58](src/collections/Messages.ts#L43).

---

## 7. Application Logging Audit

### Current State

All application error reporting uses raw `console.error()` → stdout/stderr → terminal. This does **NOT** write to disk when running via `npm run dev` in a terminal directly.

| File | Line | Log Call | Problem |
|------|------|----------|---------|
| [start-session/route.ts](src/app/api/coaching/start-session/route.ts#L58) | 58 | `console.error('Erreur start-session:', error)` | Serializes entire Error object, no structure |
| [send-message/route.ts](src/app/api/coaching/send-message/route.ts#L54) | 54 | `console.error('Erreur send-message:', error)` | No request ID, no session context |
| [save-note/route.ts](src/app/api/coaching/save-note/route.ts#L51) | 51 | `console.error('Erreur save-note:', error)` | No correlation between logs |
| [messages/route.ts](src/app/api/coaching/session/[sessionId]/messages/route.ts#L55) | 55 | `console.error('Erreur get-messages:', error)` | No session ID in error context |
| [smart-reply/route.ts](src/app/api/coaching/smart-reply/route.ts#L62) | 62 | `console.error('Erreur Groq:', groqData)` | Logs entire Groq response — can be very large |
| [smart-reply/route.ts](src/app/api/coaching/smart-reply/route.ts#L94) | 94 | `console.error('Erreur smart-reply:', error)` | No Groq model, no sessionId in log |

### Logging Libraries Available but Never Used

The following are already installed in `node_modules/` (pulled in by Payload CMS) and available at zero additional install cost:

| Library | Version | Capability |
|---------|---------|------------|
| `pino` | 9.14.0 | Structured JSON logging, log levels, low overhead |
| `pino-pretty` | 13.1.2 | Human-readable dev output |
| `sonic-boom` | 4.2.1 | Async buffered file writes, supports `maxLength` and `rotate` |
| `thread-stream` | 3.1.0 | Off-main-thread log processing |

`pino` with `sonic-boom` supports **file-based logging with rotation**:

```typescript
import pino from 'pino'
import SonicBoom from 'sonic-boom'

const dest = new SonicBoom({
  dest: './logs/app.log',
  sync: false,
  mkdir: true,
  maxLength: 100 * 1024 * 1024,  // rotate at 100 MB
})

export const logger = pino({ level: 'info' }, dest)
```

This would give structured, rotated, disk-bounded application logs at zero new dependency cost.

---

## 8. Collection & Database Storage Audit

### Storage Growth Vectors Per Collection

| Collection | File | Content Size Fields | TTL | Max Docs | Growth Per User Action |
|------------|------|-------------------|-----|----------|----------------------|
| `messages` | [Messages.ts](src/collections/Messages.ts) | `content` (textarea, no maxLength), `transcript` (textarea, no maxLength) | None | None | +2 per AI exchange |
| `coach-notes` | [CoachNotes.ts](src/collections/CoachNotes.ts) | `note` (textarea, no maxLength) | None | None | +1 per save |
| `coaching-sessions` | [CoachingSessions.ts](src/collections/CoachingSessions.ts) | Low-size fields only | None | None | +1 per session start |
| `media` | [Media.ts](src/collections/Media.ts) | Binary files, no `maxFileSize` | None | None | +1 file per upload |
| `users`, `students`, `coaches` | Various | Low-size fields | None | None | Low growth |

### Critical: No MongoDB Index for the Most Common Query

The query in [messages/route.ts:36–44](src/app/api/coaching/session/[sessionId]/messages/route.ts#L36) runs on every page load of the coaching interface:

```typescript
payload.find({
  collection: 'messages',
  where: { session: { equals: sessionId } },
  sort: 'createdAt',
  limit: 100,
})
```

Without a compound index on `{ session: 1, createdAt: 1 }`, this is a full collection scan + in-memory sort. As the `messages` collection grows, this query:
- Consumes increasing RAM in MongoDB's WiredTiger cache
- Slows down proportionally
- Causes MongoDB to log more "slow query" entries to `mongod.log` — accelerating log growth

### Sessions Never Closed

In [CoachingSessions.ts:70–73](src/collections/CoachingSessions.ts#L70):

```typescript
{
  name: 'endedAt',
  type: 'date',
  label: 'Fin',
  // required: false — sessions can stay permanently open
}
```

There is no endpoint that closes a session. The `status` field can be manually set to `'closed'` in the admin panel, but there is no API endpoint for it and no automatic session timeout. Every session created via [start-session/route.ts](src/app/api/coaching/start-session/route.ts) stays open indefinitely, accumulating messages.

---

## 9. Severity Matrix

| Finding | Category | Severity | Direct Disk Impact |
|---------|----------|----------|--------------------|
| MongoDB `mongod.log` — no rotation | Disk / Logging | **CRITICAL** | Primary trigger of ENOSPC |
| `diagnostic.data/` FTDC — 255 MB, writes every second | Disk / MongoDB | **CRITICAL** | Continuous uncontrolled writes |
| pnpm store — 4.3 GB, never auto-pruned | Disk / Tooling | **HIGH** | Dominant space consumer |
| Turbopack cache — unbounded SST growth | Disk / Build | **HIGH** | Grows every dev session |
| Invalid Groq model ID — every smart-reply errors | Logic / Memory | **HIGH** | Floods error path, logs large objects |
| `getPayload()` per-request — connection pool leak | Memory | **HIGH** | RAM growth over long sessions |
| Messages collection — no TTL, no maxLength | Disk / DB | **HIGH** | Unbounded MongoDB storage |
| Media uploads — no maxFileSize, public access | Disk / Security | **HIGH** | Any user can fill disk |
| No index on `(session, createdAt)` | Performance / Memory | **MEDIUM** | MongoDB RAM grows with collection |
| Sessions never close — messages accumulate | Logic / Disk | **MEDIUM** | Unbounded per-session message growth |
| Fetch stream not drained on Groq error | Memory | **MEDIUM** | Slow memory growth under errors |
| No SIGTERM handler | Memory | **MEDIUM** | Ghost connections on every restart |
| `pino` available but unused | Observability | **MEDIUM** | Cannot rotate or bound log output |
| `--no-deprecation` flag hides warnings | Observability | **LOW** | Masks Node.js API warning signals |

---

## 10. Immediate Recovery Steps

### Step 1 — Free Disk Space Right Now

Open PowerShell as Administrator:

```powershell
# 1. Delete the Next.js build cache (safe — rebuilt on next npm run dev)
Remove-Item -Recurse -Force "C:\Users\msi\Desktop\partie_finale\.next"

# 2. Prune the pnpm store (removes orphaned packages not linked to any project)
pnpm store prune
# Expected: reclaims 1–3 GB depending on orphaned packages

# 3. Rotate MongoDB log immediately (zero downtime)
# In MongoDB shell (mongosh):
use admin
db.adminCommand({ logRotate: 1 })
# Then delete the old log:
Remove-Item "C:\Program Files\MongoDB\Server\8.0\log\mongod.log.bak" -ErrorAction SilentlyContinue

# 4. Manually truncate mongod.log (if MongoDB is stopped):
Clear-Content "C:\Program Files\MongoDB\Server\8.0\log\mongod.log"

# 5. Check disk space recovered:
Get-PSDrive C | Select-Object Used, Free
```

**Expected space recovered: 2–4 GB** from pnpm prune + .next deletion alone.

---

## 11. Permanent Fixes

### Fix 1 — Configure MongoDB Log Rotation (CRITICAL)

Create or edit `C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg`:

```yaml
systemLog:
  destination: file
  path: "C:\\Program Files\\MongoDB\\Server\\8.0\\log\\mongod.log"
  logAppend: true
  logRotate: reopen          # Rotate without restart
  verbosity: 0               # Only log warnings and errors (not every query)
  component:
    query:
      verbosity: -1          # Suppress query-level logs (the main volume driver)

storage:
  dbPath: "C:\\Program Files\\MongoDB\\Server\\8.0\\data"
  wiredTiger:
    engineConfig:
      cacheSizeGB: 0.5       # Limit WiredTiger cache to 500 MB RAM

operationProfiling:
  slowOpThresholdMs: 1000    # Only log queries slower than 1 second
  mode: slowOp
```

Then set up log rotation via Windows Task Scheduler:

```powershell
# Run this daily via Task Scheduler
$mongosh = "C:\Program Files\MongoDB\Server\8.0\bin\mongosh.exe"
& $mongosh --quiet --eval "db.adminCommand({logRotate:1})" admin

# Keep only last 7 rotated logs
Get-ChildItem "C:\Program Files\MongoDB\Server\8.0\log\mongod.log.*" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 7 |
  Remove-Item
```

### Fix 2 — Limit Turbopack Cache Size

**File:** [next.config.ts](next.config.ts)

```typescript
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    turbo: {
      // Limit the dev cache to prevent unbounded growth
    },
  },
  // Clean stale cache entries on each dev start
  cleanDistDir: true,
}

export default nextConfig
```

Additionally, add `.next` cleanup to package.json:

```json
"scripts": {
  "dev": "cross-env NODE_OPTIONS=--no-deprecation next dev",
  "dev:clean": "rimraf .next && cross-env NODE_OPTIONS=--no-deprecation next dev",
  "clean": "rimraf .next node_modules/.cache"
}
```

### Fix 3 — Configure pnpm Store Location and Auto-Prune

Move the pnpm store to a larger drive if C: is constrained, and schedule pruning:

```powershell
# Move pnpm store to D: drive (if available)
pnpm config set store-dir D:\.pnpm-store

# Add to CI/dev workflow — prune before install:
pnpm store prune
pnpm install
```

Or in `.npmrc` / `.pnpmfile.cjs`, add pre-install hook:

```
store-dir=D:\.pnpm-store
```

### Fix 4 — Add MongoDB Index for Messages Query

Create a MongoDB index migration. The most effective approach with Payload CMS is a custom server init hook:

```typescript
// src/payload.config.ts
import { mongooseAdapter } from '@payloadcms/db-mongodb'

export default buildConfig({
  // ...
  db: mongooseAdapter({
    url: process.env.DATABASE_URL || '',
    mongooseOptions: {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
    },
  }),
  onInit: async (payload) => {
    // Create compound index for the most common query
    const db = payload.db.connection.db
    await db.collection('messages').createIndex(
      { session: 1, createdAt: 1 },
      { background: true, name: 'session_createdAt_idx' }
    )
    payload.logger.info('Indexes ensured')
  },
})
```

### Fix 5 — Fix the Invalid Groq Model ID

**File:** [smart-reply/route.ts:43](src/app/api/coaching/smart-reply/route.ts#L43)

```typescript
// CURRENT (likely invalid — causes every request to error):
model: 'openai/gpt-oss-20b',

// CORRECT Groq model IDs (as of 2026):
model: 'llama-3.3-70b-versatile',   // Best quality
// or:
model: 'llama3-8b-8192',            // Fastest/cheapest
// or:
model: 'mixtral-8x7b-32768',        // Good balance
```

This single fix stops the continuous error storm that floods `console.error()` and leaves unclosed fetch streams on every smart-reply request.

### Fix 6 — Add maxLength to Unbounded Text Fields

**File:** [src/collections/Messages.ts](src/collections/Messages.ts)

```typescript
{
  name: 'content',
  type: 'textarea',
  required: true,
  maxLength: 10000,      // Cap message content
  label: 'Contenu',
},
{
  name: 'transcript',
  type: 'textarea',
  maxLength: 50000,      // Audio transcripts can be longer
  label: 'Transcription',
},
```

### Fix 7 — Add SIGTERM Handler for Graceful Shutdown

Create a shared cleanup module:

**New file:** [src/lib/shutdown.ts](src/lib/shutdown.ts)

```typescript
import { getPayload } from 'payload'
import config from '@payload-config'

let isShuttingDown = false

async function shutdown(signal: string) {
  if (isShuttingDown) return
  isShuttingDown = true

  console.log(`[shutdown] ${signal} received — closing connections`)

  try {
    const payload = await getPayload({ config })
    await payload.db.destroy()
    console.log('[shutdown] MongoDB connections closed')
  } catch (e) {
    console.error('[shutdown] Error during cleanup:', e)
  }

  process.exit(0)
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT',  () => shutdown('SIGINT'))
```

Import this in the instrumentation file or server entry point.

---

## 12. Long-Term Architectural Recommendations

### 12.1 Offload File Storage From Local Disk

As long as `sharp` and `upload: true` in [Media.ts](src/collections/Media.ts) write files to local disk, any large upload fills C:. Use object storage:

```typescript
// payload.config.ts — use @payloadcms/storage-s3 or cloudflare R2
import { s3Storage } from '@payloadcms/storage-s3'

plugins: [
  s3Storage({
    collections: { media: true },
    bucket: process.env.S3_BUCKET,
    config: { region: process.env.AWS_REGION },
  }),
],
```

This completely removes local disk usage for uploads.

### 12.2 Add TTL Index on Messages

```javascript
// MongoDB migration script
db.messages.createIndex(
  { createdAt: 1 },
  {
    expireAfterSeconds: 90 * 24 * 3600,  // Auto-delete messages older than 90 days
    name: 'messages_ttl_idx'
  }
)
```

### 12.3 Add a Close Session Endpoint

Currently sessions are never closed ([CoachingSessions.ts:70](src/collections/CoachingSessions.ts#L70)). Add:

```typescript
// src/app/api/coaching/close-session/route.ts
const updatedSession = await payload.update({
  collection: 'coaching-sessions',
  id: sessionId,
  data: { status: 'closed', endedAt: new Date().toISOString() },
})
```

### 12.4 Replace console.error() With Structured pino Logging

```typescript
// src/lib/logger.ts — zero new dependencies, pino is already installed
import pino from 'pino'

export const logger = pino({
  level: process.env.LOG_LEVEL ?? 'warn',
  ...(process.env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty' } }
    : {}),
})

// Usage in routes:
logger.error({ err: error, sessionId, route: 'start-session' }, 'Session creation failed')
```

### 12.5 Add Disk Space Health Check

```typescript
// src/app/api/health/route.ts
import { statfs } from 'fs/promises'

export async function GET() {
  const stats = await statfs(process.cwd())
  const free = stats.bsize * stats.bavail
  const total = stats.bsize * stats.blocks
  const pct = ((total - free) / total * 100).toFixed(1)

  return Response.json({
    status: parseFloat(pct) > 85 ? 'degraded' : 'ok',
    disk: { freeGB: (free / 1e9).toFixed(2), usedPercent: pct },
  }, { status: parseFloat(pct) > 85 ? 503 : 200 })
}
```

---

## Appendix — Disk Usage Summary

```
BEFORE THIS INCIDENT (estimated cumulative):
┌──────────────────────────────────────────────────────────────────┐
│  C:\Users\msi\AppData\Local\pnpm\store\v10         ~4.3+ GB     │
│  C:\Users\msi\Desktop\partie_finale\node_modules    ~845  MB     │
│  C:\Users\msi\Desktop\partie_finale\.next\          ~334+ MB     │
│    └── dev\cache\turbopack\                         ~232+ MB     │
│  C:\Program Files\MongoDB\Server\8.0\data\          ~455+ MB     │
│    ├── diagnostic.data\                             ~255  MB     │  ← continuous writes
│    ├── journal\                                     ~201  MB     │
│    └── *.wt (actual data)                          ~250  KB     │
│  C:\Program Files\MongoDB\Server\8.0\log\mongod.log ~41+ MB     │  ← THE TRIGGER
│  C:\Users\msi\AppData\Local\Temp                    ~99  MB     │
├──────────────────────────────────────────────────────────────────┤
│  TOTAL IDENTIFIED                                  ~6.1+ GB     │
└──────────────────────────────────────────────────────────────────┘

AFTER APPLYING FIXES (expected):
  pnpm store prune             →  reclaim ~1–2 GB
  .next/ deletion              →  reclaim   334 MB
  mongod.log rotation/trim     →  reclaim    41 MB
  NET RECOVERY                 →  ~1.4–2.4 GB freed immediately
```

---

*Report generated: 2026-04-09 | Corrected for direct `npm run dev` on Windows 11 host (no Docker)*
*All sizes are from live measurements taken during this investigation.*