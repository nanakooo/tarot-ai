package com.shike.meal;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;

/** 一条饮食记录对应 meal_records 表的一行，主键由数据库生成。 */
@Data
@Entity
@Table(name = "meal_records", indexes = {
        @Index(name = "idx_meal_user_date", columnList = "user_id,meal_date")
})
public class MealRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "user_id", nullable = false)
    private Long userId;
    @Column(name = "meal_date", nullable = false)
    private LocalDate mealDate;
    @Column(name = "meal_type", nullable = false, length = 20)
    private String mealType;
    @Column(nullable = false, length = 300)
    private String foodName;
    @Column(length = 100)
    private String portion = "适量";
    private Integer estimatedCalories;
    @Column(length = 500)
    private String note = "";
    private LocalDateTime createdAt = LocalDateTime.now();
}
