package com.shike.meal;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

import static org.springframework.http.HttpStatus.NOT_FOUND;

/** 业务层负责默认值和数据归属。HTTP 状态码由控制器或 Spring 处理。 */
@Service
public class MealService {
    private final MealRecordRepository repository;

    public MealService(MealRecordRepository repository) {
        this.repository = repository;
    }

    /** 只读事务用于查询，按日期倒序，同一天按最新录入优先。 */
    @Transactional(readOnly = true)
    public List<MealRecord> list() {
        return repository.findByUserIdOrderByMealDateDescIdDesc(ProfileService.DEFAULT_USER_ID);
    }

    @Transactional
    public MealRecord create(MealRequest request) {
        MealRecord meal = new MealRecord();
        meal.setUserId(ProfileService.DEFAULT_USER_ID);
        meal.setMealDate(request.mealDate());
        meal.setMealType(request.mealType());
        meal.setFoodName(request.foodName().trim());
        meal.setPortion(request.portion() == null || request.portion().isBlank() ? "适量" : request.portion().trim());
        meal.setEstimatedCalories(request.estimatedCalories());
        meal.setNote(request.note() == null ? "" : request.note());
        return repository.save(meal);
    }

    /** 在同一事务中先按用户和记录 ID 查询，再删除。找不到时返回 404。 */
    @Transactional
    public void delete(Long id) {
        MealRecord meal = repository.findByIdAndUserId(id, ProfileService.DEFAULT_USER_ID)
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "饮食记录不存在"));
        repository.delete(meal);
    }
}
