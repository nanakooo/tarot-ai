package com.shike.meal;

import org.springframework.data.jpa.repository.JpaRepository;
import java.time.LocalDate;
import java.util.Optional;

/** 按唯一键定位当天某餐的缓存。未命中时返回空的 Optional。 */
public interface RecommendationRepository extends JpaRepository<Recommendation, Long> {
    Optional<Recommendation> findByUserIdAndRecommendDateAndMealType(Long userId, LocalDate date, String mealType);
}
