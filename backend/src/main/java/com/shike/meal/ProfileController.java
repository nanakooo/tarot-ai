package com.shike.meal;

import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/profile")
public class ProfileController {
    private final ProfileService profileService;

    public ProfileController(ProfileService profileService) {
        this.profileService = profileService;
    }

    @GetMapping
    public UserProfile getProfile() {
        return profileService.getOrCreate();
    }

    @PutMapping
    public UserProfile updateProfile(@Valid @RequestBody UserProfileRequest request) {
        return profileService.update(request);
    }
}
