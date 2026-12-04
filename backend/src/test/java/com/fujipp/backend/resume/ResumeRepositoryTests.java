package com.fujipp.backend.resume;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class ResumeRepositoryTests {
    JdbcTemplate jdbc;
    ResumeRepository repository;
    UUID first = UUID.randomUUID(), second = UUID.randomUUID();
    @BeforeEach void setup() {
        jdbc = new JdbcTemplate(new DriverManagerDataSource("jdbc:h2:mem:resume-" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1;MODE=PostgreSQL", "sa", ""));
        jdbc.execute("CREATE SCHEMA private");
        jdbc.execute("CREATE TABLE private.resume_documents (id UUID PRIMARY KEY, title TEXT, size_bytes INTEGER, resource_key TEXT, pdf_data BYTEA, updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP)");
        jdbc.execute("CREATE TABLE private.resume_settings (id INTEGER PRIMARY KEY, active_id UUID REFERENCES private.resume_documents(id), updated_at TIMESTAMP WITH TIME ZONE, updated_by UUID)");
        jdbc.update("INSERT INTO private.resume_documents (id, title, size_bytes, resource_key) VALUES (?, 'Software Engineer', 10, 'software-engineer')", first);
        jdbc.update("INSERT INTO private.resume_documents (id, title, size_bytes, pdf_data) VALUES (?, 'Updated resume', 5, ?)", second, new byte[]{1,2,3,4,5});
        jdbc.update("INSERT INTO private.resume_settings (id, active_id) VALUES (1, ?)", first);
        repository = new ResumeRepository(jdbc);
    }
    @Test void publicationChangesPointerAndKeepsPreviousVersion() {
        assertEquals(first, repository.active().id());
        repository.publish(second, UUID.randomUUID());
        assertEquals(second, repository.active().id());
        assertEquals(2, repository.list().size());
        assertArrayEquals(new byte[]{1,2,3,4,5}, repository.pdf(second));
        repository.publish(first, UUID.randomUUID());
        assertEquals(first, repository.active().id());
    }
    @Test void missingVersionDoesNotChangePublishedResume() {
        assertThrows(ResponseStatusException.class, () -> repository.publish(UUID.randomUUID(), UUID.randomUUID()));
        assertThrows(ResponseStatusException.class, () -> repository.pdf(UUID.randomUUID()));
        assertEquals(first, repository.active().id());
    }
    @Test void bootstrapPdfMatchesSuppliedResource() throws Exception {
        assertArrayEquals(new ClassPathResource("resumes/software-engineer.pdf").getContentAsByteArray(), repository.pdf(first));
        for (String key : new String[]{"software-engineer", "frontend-developer", "backend-developer", "programmer", "system-engineer", "ux-ui"}) {
            byte[] data = new ClassPathResource("resumes/" + key + ".pdf").getContentAsByteArray();
            assertEquals("%PDF-", new String(data, 0, 5, java.nio.charset.StandardCharsets.US_ASCII));
        }
    }
}
