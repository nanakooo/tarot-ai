package com.shike.meal;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 按用户、日期、餐次保存推荐。复合唯一约束防止同一餐重复插入。 */
@Data
@Entity
@Table(name = "recommendations", uniqueConstraints = {
        @UniqueConstraint(name = "uk_recommendation", columnNames = {"user_id", "recommend_date", "meal_type"})
})
public class Recommendation {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "user_id", nullable = false)
    private Long userId;
    @Column(name = "recommend_date", nullable = false)
    private LocalDate recommendDate;
    @Column(name = "meal_type", nullable = false, length = 20)
    private String mealType;
    @Lob
    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String payload;
    private LocalDateTime createdAt = LocalDateTime.now();
}
