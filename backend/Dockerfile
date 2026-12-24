# 第一阶段使用 JDK 编译，并运行基于内存 H2 的测试。
FROM maven:3.9.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
COPY src src
RUN mvn -B package

# 第二阶段只需要 JRE 和打包好的应用，不需要 Maven 或源码。
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/meal-planner-*.jar app.jar
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
