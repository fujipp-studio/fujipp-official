# Resume

`/` remains the main portfolio. `/resume` is the public online reader; `/resume.pdf`
redirects temporarily to `https://api.fujipp.com/api/v1/resume.pdf`, which returns
`application/pdf` with an attachment filename. The Apache rule precedes asset and
Discord preview rewrites, so direct download requests never receive SPA HTML.
The Vue download route supports local development and other SPA hosts.

## Administration

Open **Admin → Resume** (`/admin/resume`). Six supplied variants are available,
with Software Engineer initially published. Select a file and preview it before
pressing **Publish selected resume**. Both public URLs resolve the same active ID.
Upload a PDF with a descriptive title (maximum 120 characters, 8 MiB per file);
uploading adds a new version without changing the published version. Publish it
when ready. Older versions remain available for switching back.

Only active administrators can list, preview, upload or publish private versions.
The actor comes from the JWT. Public endpoints expose only active metadata/content.
PDF responses and metadata use `no-store`. The browser fetches previews as blobs
and renders them with PDF.js, with responsive
page sizing, Previous/Next controls and extracted text for screen readers. Rendering
is limited to one page at a time. The PDF worker loads only on Resume pages; the
existing Backend frame protection remains intact. Open PDF opens the original file.

## Storage and delivery

The append-only migration creates private `resume_documents` and `resume_settings`
tables with RLS and explicit Backend grants. The supplied PDFs ship under
`backend/src/main/resources/resumes/` as bootstrap content; their constrained keys,
sizes and titles are seeded by the migration. They are outside static resources.
New uploads store their bytes in PostgreSQL and survive Backend/Frontend deploys.
No FTP writes, new storage account or manual production SQL is needed for edits.
Do not remove bootstrap files while database rows reference them.

Deploy the ordered Database gate and Backend before publishing the Frontend for
the first time. Existing service selection pairs Backend/Runner releases for API
and security changes; no Runner bootstrap contract is changed. Normal CI/CD handles
the migration and both service checks. No deployment has been performed locally.

## Checks

- `ResumeControllerTests`: public downloads, no-store headers, admin role checks,
  actor attribution, upload size/signature validation and publish validation.
- `ResumeRepositoryTests`: active pointer, private version reads, bundled PDF
  bytes and publication persistence against a local H2 test schema.
- `resume.smoke.spec.ts`: guest reader, load retry, admin preview/upload/publish,
  rejected publication retry, corrupt-file recovery, pagination, Thai navigation,
  role guard, and Desktop/Mobile EN/TH Light/Dark captures.
- `deploy/postgres/checks/resume.sql`: catalog constraints, RLS, backend grants and
  lack of anonymous/authenticated table access, without reading production rows.
