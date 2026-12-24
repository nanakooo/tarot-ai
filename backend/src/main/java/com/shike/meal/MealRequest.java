package com.shike.meal;

import jakarta.validation.constraints.*;
import java.time.LocalDate;

/** 新增饮食记录的输入。用户编号由服务端填写，避免把整个实体直接作为请求体。 */
public record MealRequest(
        @NotNull LocalDate mealDate,
        @NotBlank @Pattern(regexp = "breakfast|lunch|dinner|snack") String mealType,
        @NotBlank @Size(max = 300) String foodName,
        @Size(max = 100) String portion,
        @Min(0) @Max(10000) Integer estimatedCalories,
        @Size(max = 500) String note
) {
}
