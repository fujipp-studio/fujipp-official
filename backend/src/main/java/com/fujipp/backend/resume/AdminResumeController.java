package com.fujipp.backend.resume;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin/resumes")
@PreAuthorize("hasRole('ADMIN')")
class AdminResumeController {
    private final ResumeRepository repository;
    AdminResumeController(ResumeRepository repository) { this.repository = repository; }

    @GetMapping
    ResponseEntity<ResumeLibrary> list() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new ResumeLibrary(repository.active().id(), repository.list()));
    }

    @PostMapping(consumes = "multipart/form-data")
    ResponseEntity<ResumeDocument> upload(@AuthenticationPrincipal Jwt jwt,
            @RequestParam String title, @RequestParam MultipartFile file) throws IOException {
        if (title.isBlank() || title.strip().length() > 120 || file.isEmpty() || file.getSize() > 8 * 1024 * 1024)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A title and a PDF up to 8 MB are required");
        byte[] pdf = file.getBytes();
        if (pdf.length < 5 || !new String(pdf, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The file must be a PDF");
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(repository.upload(title.strip(), pdf, UUID.fromString(jwt.getSubject())));
    }

    @PutMapping("/active")
    ResponseEntity<ResumeDocument> publish(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PublishRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(repository.publish(request.id(), UUID.fromString(jwt.getSubject())));
    }

    @GetMapping("/{id}/preview.pdf")
    ResponseEntity<byte[]> preview(@PathVariable UUID id) { return ResumeController.pdf(repository.pdf(id), true); }

    record ResumeLibrary(UUID activeId, List<ResumeDocument> documents) {}
    record PublishRequest(@NotNull UUID id) {}
}
