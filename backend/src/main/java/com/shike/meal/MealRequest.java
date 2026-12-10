package com.shike.meal;

import jakarta.validation.constraints.*;
import java.time.LocalDate;

public record MealRequest(
        @NotNull LocalDate mealDate,
        @NotBlank @Pattern(regexp = "breakfast|lunch|dinner|snack") String mealType,
        @NotBlank @Size(max = 300) String foodName,
        @Size(max = 100) String portion,
        @Min(0) @Max(10000) Integer estimatedCalories,
        @Size(max = 500) String note
) {
}
