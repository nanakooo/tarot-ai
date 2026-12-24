package com.shike.meal;

import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.List;

/** 饮食接口。控制器只负责接收参数、触发校验和构造 HTTP 响应。 */
@RestController
@RequestMapping("/api/meals")
public class MealController {
    private final MealService service;

    public MealController(MealService service) {
        this.service = service;
    }

    @GetMapping
    public List<MealRecord> list() {
        return service.list();
    }

    @PostMapping
    public MealRecord create(@Valid @RequestBody MealRequest request) {
        return service.create(request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
