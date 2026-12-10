package com.shike.meal;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;
import java.time.LocalDateTime;

@Data
@Entity
@Table(name = "user_profiles")
public class UserProfile {
    @Id
    private Long id;
    private String nickname = "朋友";
    private String gender = "female";
    private Integer age = 28;
    private Double heightCm = 165.0;
    private Double weightKg = 55.0;
    private String activityLevel = "light";
    private String goal = "balanced";
    @Column(length = 1000)
    private String healthConditions = "";
    @Column(length = 1000)
    private String allergies = "";
    @Column(length = 1000)
    private String favoriteCuisines = "家常菜,粤菜";
    @Column(length = 1000)
    private String dislikedFoods = "";
    private LocalDateTime updatedAt = LocalDateTime.now();
}
