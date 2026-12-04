package com.fujipp.backend.resume;

import com.fujipp.backend.auth.*;
import com.fujipp.backend.config.ApiExceptionHandler;
import com.fujipp.backend.config.SecurityConfig;
import com.fujipp.backend.security.SecurityAuditService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest({ResumeController.class, AdminResumeController.class})
@Import({SecurityConfig.class, ApiExceptionHandler.class})
class ResumeControllerTests {
    @Autowired MockMvc mvc;
    @MockitoBean ResumeRepository repository;
    @MockitoBean CurrentUserService currentUserService;
    @MockitoBean AuthIdentityProjection identityProjection;
    @MockitoBean ImpersonationService impersonationService;
    @MockitoBean SecurityAuditService securityAuditService;
    @MockitoBean JwtDecoder jwtDecoder;
    static final UUID ID = UUID.fromString("00000000-0000-4000-8000-000000000001");
    static final ResumeDocument DOCUMENT = new ResumeDocument(ID, "Software Engineer", 14, OffsetDateTime.parse("2026-12-04T00:00:00Z"));
    static final byte[] PDF = "%PDF-1.7\n%%EOF".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    static final String ADMIN = "/api/v1/admin/resumes";

    @Test void guestsReadOnlyPublishedMetadataAndDownloadActualPdf() throws Exception {
        when(repository.active()).thenReturn(DOCUMENT);
        when(repository.pdf(ID)).thenReturn(PDF);
        mvc.perform(get("/api/v1/resume")).andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Software Engineer"))
                .andExpect(jsonPath("$.resourceKey").doesNotExist())
                .andExpect(header().string("Cache-Control", "no-store"));
        mvc.perform(head("/api/v1/resume.pdf")).andExpect(status().isOk())
                .andExpect(header().longValue("Content-Length", PDF.length))
                .andExpect(content().string(""));
        for (String path : List.of("/api/v1/resume.pdf", "/api/v1/resume/preview.pdf")) {
            mvc.perform(get(path)).andExpect(status().isOk())
                    .andExpect(content().contentType("application/pdf"))
                    .andExpect(content().bytes(PDF)).andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith(path.endsWith("preview.pdf") ? "inline;" : "attachment;")));
        }
    }
    @Test void guestsCannotAccessPrivateVersionsOrWrite() throws Exception {
        mvc.perform(get(ADMIN)).andExpect(status().isUnauthorized());
        mvc.perform(get(ADMIN + "/" + ID + "/preview.pdf")).andExpect(status().isUnauthorized());
        mvc.perform(put(ADMIN + "/active").contentType("application/json").content("{\"id\":\"" + ID + "\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(multipart(ADMIN).file(new MockMultipartFile("file", "resume.pdf", "application/pdf", PDF)).param("title", "Resume"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(repository);
    }
    @ParameterizedTest @EnumSource(value=AppRole.class, names="ADMIN", mode=EnumSource.Mode.EXCLUDE)
    void otherRolesCannotManageResumes(AppRole role) throws Exception {
        authorize(role);
        mvc.perform(get(ADMIN).with(jwt().jwt(j -> j.subject(ID.toString())))).andExpect(status().isForbidden());
        mvc.perform(get(ADMIN + "/" + ID + "/preview.pdf").with(jwt().jwt(j -> j.subject(ID.toString())))).andExpect(status().isForbidden());
        mvc.perform(put(ADMIN + "/active").with(jwt().jwt(j -> j.subject(ID.toString())))
                .contentType("application/json").content("{\"id\":\"" + ID + "\"}")).andExpect(status().isForbidden());
        mvc.perform(multipart(ADMIN).file(new MockMultipartFile("file", "resume.pdf", "application/pdf", PDF)).param("title", "Resume")
                .with(jwt().jwt(j -> j.subject(ID.toString())))).andExpect(status().isForbidden());
        verifyNoInteractions(repository);
    }
    @Test void adminUploadsWithoutPublishingAndActorComesFromJwt() throws Exception {
        authorize(AppRole.ADMIN);
        when(repository.upload(eq("New resume"), any(byte[].class), eq(ID))).thenReturn(DOCUMENT);
        mvc.perform(multipart(ADMIN).file(new MockMultipartFile("file", "resume.pdf", "application/pdf", PDF))
                .param("title", "  New resume  ").with(jwt().jwt(j -> j.subject(ID.toString()))))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.id").value(ID.toString()));
        verify(repository).upload(eq("New resume"), eq(PDF), eq(ID));
        verify(repository, never()).publish(any(), any());
        when(repository.publish(ID, ID)).thenReturn(DOCUMENT);
        mvc.perform(put(ADMIN + "/active").with(jwt().jwt(j -> j.subject(ID.toString())))
                .contentType("application/json").content("{\"id\":\"" + ID + "\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(ID.toString()));
        verify(repository).publish(ID, ID);
    }
    @Test void invalidUploadsAndMissingPublicationIdAreRejected() throws Exception {
        authorize(AppRole.ADMIN);
        for (byte[] bytes : List.of(new byte[0], "not a pdf".getBytes(), new byte[8 * 1024 * 1024 + 1])) {
            mvc.perform(multipart(ADMIN).file(new MockMultipartFile("file", "fake.pdf", "application/pdf", bytes))
                    .param("title", "Resume").with(jwt().jwt(j -> j.subject(ID.toString())))).andExpect(status().isBadRequest());
        }
        for (String title : List.of(" ", "x".repeat(121))) {
            mvc.perform(multipart(ADMIN).file(new MockMultipartFile("file", "resume.pdf", "application/pdf", PDF))
                    .param("title", title).with(jwt().jwt(j -> j.subject(ID.toString())))).andExpect(status().isBadRequest());
        }
        mvc.perform(put(ADMIN + "/active").with(jwt().jwt(j -> j.subject(ID.toString())))
                .contentType("application/json").content("{}")).andExpect(status().isBadRequest());
        verifyNoInteractions(repository);
    }
    @Test void adminCanListAndPreviewUnpublishedVersions() throws Exception {
        authorize(AppRole.ADMIN);
        when(repository.active()).thenReturn(DOCUMENT);
        when(repository.list()).thenReturn(List.of(DOCUMENT));
        when(repository.pdf(ID)).thenReturn(PDF);
        mvc.perform(get(ADMIN).with(jwt().jwt(j -> j.subject(ID.toString())))).andExpect(status().isOk())
                .andExpect(jsonPath("$.activeId").value(ID.toString())).andExpect(jsonPath("$.documents[0].title").value("Software Engineer"));
        mvc.perform(get(ADMIN + "/" + ID + "/preview.pdf").with(jwt().jwt(j -> j.subject(ID.toString()))))
                .andExpect(status().isOk()).andExpect(content().bytes(PDF));
    }
    private void authorize(AppRole role) {
        when(currentUserService.getActiveAccount(anyString())).thenReturn(new CurrentUserRepository.AccountProfile(
                ID, role, AccountStatus.ACTIVE, "admin", "Admin", null, null, null, null));
    }
}
