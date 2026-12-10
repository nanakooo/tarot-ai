package com.shike.meal;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;

@Service
public class ProfileService {
    public static final long DEFAULT_USER_ID = 1L;
    private final UserProfileRepository repository;

    public ProfileService(UserProfileRepository repository) {
        this.repository = repository;
    }

    @Transactional
    public UserProfile getOrCreate() {
        return repository.findById(DEFAULT_USER_ID).orElseGet(() -> {
            UserProfile profile = new UserProfile();
            profile.setId(DEFAULT_USER_ID);
            return repository.save(profile);
        });
    }

    @Transactional
    public UserProfile update(UserProfileRequest request) {
        UserProfile profile = getOrCreate();
        profile.setNickname(request.nickname());
        profile.setGender(request.gender());
        profile.setAge(request.age());
        profile.setHeightCm(request.heightCm());
        profile.setWeightKg(request.weightKg());
        profile.setActivityLevel(request.activityLevel());
        profile.setGoal(request.goal());
        profile.setHealthConditions(request.healthConditions());
        profile.setAllergies(request.allergies());
        profile.setFavoriteCuisines(request.favoriteCuisines());
        profile.setDislikedFoods(request.dislikedFoods());
        profile.setUpdatedAt(LocalDateTime.now());
        return repository.save(profile);
    }
}
