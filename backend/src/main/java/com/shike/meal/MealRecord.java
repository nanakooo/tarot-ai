package com.shike.meal;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@Entity
@Table(name = "meal_records", indexes = {
        @Index(name = "idx_meal_user_date", columnList = "userId,mealDate")
})
public class MealRecord {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private Long userId;
    @Column(nullable = false)
    private LocalDate mealDate;
    @Column(nullable = false, length = 20)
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
