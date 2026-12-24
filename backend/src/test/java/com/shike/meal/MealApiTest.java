package com.shike.meal;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 内存 H2 只在测试期间存在，测试不需要本机安装 MySQL。 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:meal;MODE=MySQL",
        "spring.jpa.hibernate.ddl-auto=create-drop", "agent.base-url="
})
@AutoConfigureMockMvc
class MealApiTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    @Test
    void createAndDeleteMeal() throws Exception {
        // 通过真实控制器和仓库验证默认分量、去空格以及重复删除的返回值。
        String result = mvc.perform(post("/api/meals").contentType(APPLICATION_JSON).content("""
                {"mealDate":"2026-01-01","mealType":"lunch","foodName":" 米饭 "}
                """)).andExpect(status().isOk())
                .andExpect(jsonPath("$.portion").value("适量"))
                .andExpect(jsonPath("$.foodName").value("米饭"))
                .andReturn().getResponse().getContentAsString();
        long id = json.readTree(result).get("id").asLong();
        mvc.perform(delete("/api/meals/{id}", id)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/meals/{id}", id)).andExpect(status().isNotFound());
    }

    @Test
    void invalidMealAndMissingProvider() throws Exception {
        mvc.perform(post("/api/meals").contentType(APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/profile")).andExpect(jsonPath("$.nickname").value("朋友"));
        mvc.perform(get("/api/recommendation/today")).andExpect(status().isServiceUnavailable());
    }
}
