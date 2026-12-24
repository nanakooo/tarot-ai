package com.shike.meal;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import static org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR;
import static org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE;

/** 读取缓存、准备近七天记录、请求独立饮食服务并保存结果。 */
@Service
public class RecommendationService {
    private final RecommendationRepository recommendationRepository;
    private final MealRecordRepository mealRepository;
    private final ProfileService profileService;
    private final ObjectMapper objectMapper;
    private final RestClient restClient;

    public RecommendationService(RecommendationRepository recommendationRepository,
                                 MealRecordRepository mealRepository,
                                 ProfileService profileService,
                                 ObjectMapper objectMapper,
                                 @Value("${agent.base-url}") String agentBaseUrl,
                                 @Value("${agent.read-timeout-ms:180000}") int agentReadTimeoutMs) {
        this.recommendationRepository = recommendationRepository;
        this.mealRepository = mealRepository;
        this.profileService = profileService;
        this.objectMapper = objectMapper;
        // 塔罗服务没有 /recommend。未配置独立饮食服务时仍可读取已有推荐。
        if (agentBaseUrl.isBlank()) {
            this.restClient = null;
            return;
        }
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        // 推理型模型（如 spark-x2.6）单次推荐可能需要 80s 以上，超时需大于 Agent 侧 LLM_TIMEOUT
        factory.setReadTimeout(agentReadTimeoutMs);
        this.restClient = RestClient.builder().baseUrl(agentBaseUrl).requestFactory(factory).build();
    }

    public Map<String, Object> getToday(String mealType) {
        LocalDate today = LocalDate.now();
        return recommendationRepository.findByUserIdAndRecommendDateAndMealType(
                        ProfileService.DEFAULT_USER_ID, today, mealType)
                .map(this::readPayload)
                .orElseGet(() -> generate(mealType, today, false));
    }

    public Map<String, Object> refresh(String mealType) {
        return generate(mealType, LocalDate.now(), true);
    }

    // 网络请求可能很慢，不能用一个数据库事务包住整段逻辑。各仓库方法独立读写。
    private Map<String, Object> generate(String mealType, LocalDate today, boolean refresh) {
        if (restClient == null) {
            throw new ResponseStatusException(SERVICE_UNAVAILABLE, "尚未配置独立的饮食推荐服务");
        }
        UserProfile profile = profileService.getOrCreate();
        List<MealRecord> recentMeals = mealRepository
                .findByUserIdAndMealDateBetweenOrderByMealDateDescIdDesc(
                        ProfileService.DEFAULT_USER_ID, today.minusDays(6), today);
        Map<String, Object> request = new HashMap<>();
        request.put("profile", profile);
        request.put("recent_meals", recentMeals);
        request.put("meal_type", mealType);
        request.put("recommend_date", today.toString());
        request.put("variation", refresh ? ThreadLocalRandom.current().nextInt(1, 100000) : 0);
        if (refresh) {
            recommendationRepository.findByUserIdAndRecommendDateAndMealType(
                            ProfileService.DEFAULT_USER_ID, today, mealType)
                    .ifPresent(existing -> {
                        Map<String, Object> previous = readPayload(existing);
                        request.put("excluded_dish", previous.getOrDefault("dishName", ""));
                    });
        }
        return fetchAndSave(request, today, mealType);
    }

    /** 同一天、同一用户、同一餐次复用一条记录，刷新只替换 JSON 内容。 */
    private Map<String, Object> fetchAndSave(Map<String, Object> request, LocalDate today, String mealType) {
        try {
            Map<String, Object> payload = restClient.post()
                    .uri("/recommend")
                    .body(request)
                    .retrieve()
                    .body(new org.springframework.core.ParameterizedTypeReference<>() {});
            if (payload == null) {
                throw new IllegalStateException("Agent returned an empty response");
            }
            String json = objectMapper.writeValueAsString(payload);
            Recommendation recommendation = recommendationRepository
                    .findByUserIdAndRecommendDateAndMealType(ProfileService.DEFAULT_USER_ID, today, mealType)
                    .orElseGet(Recommendation::new);
            recommendation.setUserId(ProfileService.DEFAULT_USER_ID);
            recommendation.setRecommendDate(today);
            recommendation.setMealType(mealType);
            recommendation.setPayload(json);
            recommendationRepository.save(recommendation);
            return payload;
        } catch (RestClientException exception) {
            throw new ResponseStatusException(SERVICE_UNAVAILABLE, "智能推荐服务暂时不可用，请稍后重试");
        } catch (JsonProcessingException | IllegalStateException exception) {
            throw new ResponseStatusException(INTERNAL_SERVER_ERROR, "推荐结果处理失败，请重试");
        }
    }

    private Map<String, Object> readPayload(Recommendation recommendation) {
        try {
            return objectMapper.readValue(recommendation.getPayload(), new TypeReference<>() {});
        } catch (JsonProcessingException exception) {
            throw new ResponseStatusException(INTERNAL_SERVER_ERROR, "推荐结果读取失败，请刷新重试");
        }
    }
}
