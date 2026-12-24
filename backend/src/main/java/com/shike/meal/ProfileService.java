package com.shike.meal;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime;

/** 档案的创建和更新入口。事务内任一步失败，数据库修改会一起回滚。 */
@Service
public class ProfileService {
    // 这是单用户演示数据。接入登录后要从服务端登录态确定用户。
    public static final long DEFAULT_USER_ID = 1L;
    private final UserProfileRepository repository;

    public ProfileService(UserProfileRepository repository) {
        this.repository = repository;
    }

    @Transactional
    public UserProfile getOrCreate() {
        // orElseGet 只在没有记录时才执行创建逻辑。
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
