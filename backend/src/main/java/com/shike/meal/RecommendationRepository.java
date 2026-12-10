package com.shike.meal;

import org.springframework.data.jpa.repository.JpaRepository;
import java.time.LocalDate;
import java.util.Optional;

public interface RecommendationRepository extends JpaRepository<Recommendation, Long> {
    Optional<Recommendation> findByUserIdAndRecommendDateAndMealType(Long userId, LocalDate date, String mealType);
}
