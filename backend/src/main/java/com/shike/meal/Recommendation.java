package com.shike.meal;

import jakarta.persistence.*;
import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@Entity
@Table(name = "recommendations", uniqueConstraints = {
        @UniqueConstraint(name = "uk_recommendation", columnNames = {"userId", "recommendDate", "mealType"})
})
public class Recommendation {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false)
    private Long userId;
    @Column(nullable = false)
    private LocalDate recommendDate;
    @Column(nullable = false, length = 20)
    private String mealType;
    @Lob
    @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String payload;
    private LocalDateTime createdAt = LocalDateTime.now();
}
