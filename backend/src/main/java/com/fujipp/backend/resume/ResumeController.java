package com.fujipp.backend.resume;

import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.RestController;

@RestController
class ResumeController {
    private final ResumeRepository repository;
    ResumeController(ResumeRepository repository) { this.repository = repository; }

    @GetMapping("/api/v1/resume")
    ResponseEntity<ResumeDocument> get() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(repository.active());
    }

    @GetMapping("/api/v1/resume.pdf")
    ResponseEntity<byte[]> download() {
        return pdf(repository.pdf(repository.active().id()), false);
    }

    @GetMapping("/api/v1/resume/preview.pdf")
    ResponseEntity<byte[]> preview() {
        return pdf(repository.pdf(repository.active().id()), true);
    }

    @RequestMapping(path = {"/api/v1/resume.pdf", "/api/v1/resume/preview.pdf"}, method = RequestMethod.HEAD)
    ResponseEntity<Void> head(HttpServletRequest request) {
        return pdfHeaders(repository.active().sizeBytes(), request.getRequestURI().endsWith("/preview.pdf")).build();
    }

    static ResponseEntity<byte[]> pdf(byte[] bytes, boolean inline) {
        return pdfHeaders(bytes.length, inline).body(bytes);
    }

    private static ResponseEntity.BodyBuilder pdfHeaders(int length, boolean inline) {
        var disposition = inline ? ContentDisposition.inline() : ContentDisposition.attachment();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_PDF).contentLength(length)
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.filename("Resume_Anawat_Boripakhirun.pdf").build().toString());
    }
}
