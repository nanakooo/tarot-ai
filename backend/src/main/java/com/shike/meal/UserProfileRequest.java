package com.shike.meal;

import jakarta.validation.constraints.*;

/** 档案更新参数。范围注解只检查非空值，缺省字段在整体更新时可能被置空。 */
public record UserProfileRequest(
        @Size(max = 30) String nickname,
        @Pattern(regexp = "female|male|other") String gender,
        @Min(1) @Max(120) Integer age,
        @DecimalMin("80") @DecimalMax("250") Double heightCm,
        @DecimalMin("20") @DecimalMax("500") Double weightKg,
        @Pattern(regexp = "sedentary|light|moderate|high") String activityLevel,
        @Pattern(regexp = "balanced|lose|gain|muscle") String goal,
        @Size(max = 1000) String healthConditions,
        @Size(max = 1000) String allergies,
        @Size(max = 1000) String favoriteCuisines,
        @Size(max = 1000) String dislikedFoods
) {
}
