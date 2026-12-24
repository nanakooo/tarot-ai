package com.shike.meal;

import org.springframework.data.jpa.repository.JpaRepository;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/** Spring Data 按方法名生成查询。Between 包含起止两天，Optional 表示可能查不到。 */
public interface MealRecordRepository extends JpaRepository<MealRecord, Long> {
    List<MealRecord> findByUserIdOrderByMealDateDescIdDesc(Long userId);
    List<MealRecord> findByUserIdAndMealDateBetweenOrderByMealDateDescIdDesc(Long userId, LocalDate from, LocalDate to);
    Optional<MealRecord> findByIdAndUserId(Long id, Long userId);
}
