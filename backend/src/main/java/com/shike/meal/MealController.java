package com.shike.meal;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;
import static org.springframework.http.HttpStatus.NOT_FOUND;

@RestController
@RequestMapping("/api/meals")
public class MealController {
    private final MealRecordRepository repository;

    public MealController(MealRecordRepository repository) {
        this.repository = repository;
    }

    @GetMapping
    public List<MealRecord> list() {
        return repository.findByUserIdOrderByMealDateDescIdDesc(ProfileService.DEFAULT_USER_ID);
    }

    @PostMapping
    public MealRecord create(@Valid @RequestBody MealRequest request) {
        MealRecord meal = new MealRecord();
        meal.setUserId(ProfileService.DEFAULT_USER_ID);
        meal.setMealDate(request.mealDate());
        meal.setMealType(request.mealType());
        meal.setFoodName(request.foodName().trim());
        meal.setPortion(request.portion() == null || request.portion().isBlank() ? "适量" : request.portion());
        meal.setEstimatedCalories(request.estimatedCalories());
        meal.setNote(request.note() == null ? "" : request.note());
        return repository.save(meal);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        MealRecord meal = repository.findByIdAndUserId(id, ProfileService.DEFAULT_USER_ID)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "饮食记录不存在"));
        repository.delete(meal);
        return ResponseEntity.noContent().build();
    }
}
