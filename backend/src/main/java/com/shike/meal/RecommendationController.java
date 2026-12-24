package com.shike.meal;

import org.springframework.web.bind.annotation.*;
import java.util.Map;

/** 旧饮食接口。today 优先用缓存，refresh 主动请求新的菜品。 */
@RestController
@RequestMapping("/api/recommendation")
public class RecommendationController {
    private final RecommendationService service;

    public RecommendationController(RecommendationService service) {
        this.service = service;
    }

    @GetMapping("/today")
    public Map<String, Object> today(@RequestParam(defaultValue = "lunch") String mealType) {
        return service.getToday(mealType);
    }

    @PostMapping("/refresh")
    public Map<String, Object> refresh(@RequestParam(defaultValue = "lunch") String mealType) {
        return service.refresh(mealType);
    }
}
