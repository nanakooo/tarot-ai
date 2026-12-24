package com.shike.meal;

import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

/** 档案接口。GET 读取档案，PUT 整体更新，@Valid 会先校验请求字段。 */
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
