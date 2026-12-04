package com.fujipp.backend.resume;

import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Repository
class ResumeRepository {
    private final JdbcTemplate jdbc;
    private static final RowMapper<ResumeDocument> METADATA = (rs, row) -> new ResumeDocument(
            rs.getObject("id", UUID.class), rs.getString("title"), rs.getInt("size_bytes"),
            rs.getObject("updated_at", OffsetDateTime.class));

    ResumeRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    ResumeDocument active() {
        return jdbc.queryForObject("""
                SELECT d.id, d.title, d.size_bytes, d.updated_at
                FROM private.resume_documents d JOIN private.resume_settings s ON s.active_id = d.id
                WHERE s.id = 1
                """, METADATA);
    }

    List<ResumeDocument> list() {
        return jdbc.query("SELECT id, title, size_bytes, updated_at FROM private.resume_documents ORDER BY updated_at DESC, title", METADATA);
    }

    byte[] pdf(UUID id) {
        return jdbc.query("SELECT resource_key, pdf_data FROM private.resume_documents WHERE id = ?", rs -> {
            if (!rs.next()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Resume not found");
            String key = rs.getString("resource_key");
            if (key == null) return rs.getBytes("pdf_data");
            // Keys are constrained in the schema, never supplied as paths by clients.
            try { return new ClassPathResource("resumes/" + key + ".pdf").getContentAsByteArray(); }
            catch (IOException e) { throw new IllegalStateException("Resume resource unavailable", e); }
        }, id);
    }

    ResumeDocument upload(String title, byte[] pdf, UUID actor) {
        return jdbc.queryForObject("""
                INSERT INTO private.resume_documents (title, pdf_data, size_bytes, updated_by)
                VALUES (?, ?, ?, ?) RETURNING id, title, size_bytes, updated_at
                """, METADATA, title, pdf, pdf.length, actor);
    }

    @Transactional
    ResumeDocument publish(UUID id, UUID actor) {
        var matches = jdbc.query("SELECT id, title, size_bytes, updated_at FROM private.resume_documents WHERE id = ?", METADATA, id);
        if (matches.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Resume not found");
        jdbc.update("UPDATE private.resume_settings SET active_id = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1", id, actor);
        return matches.getFirst();
    }
}
