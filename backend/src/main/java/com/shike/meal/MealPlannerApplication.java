package com.shike.meal;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** 旧版饮食模块的启动入口。当前塔罗聊天走 Python 服务。 */
@SpringBootApplication
public class MealPlannerApplication {
    // 由 Spring 扫描当前包及子包，自动装配控制器、业务服务和数据库仓库。
    public static void main(String[] args) {
        SpringApplication.run(MealPlannerApplication.class, args);
    }
}
