package com.fujipp.backend.resume;

import java.time.OffsetDateTime;
import java.util.UUID;

record ResumeDocument(UUID id, String title, int sizeBytes, OffsetDateTime updatedAt) {}
