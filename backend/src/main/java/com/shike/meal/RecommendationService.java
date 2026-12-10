package com.shike.meal;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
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
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        // 推理型模型（如 spark-x2.6）单次推荐可能需要 80s 以上，超时需大于 Agent 侧 LLM_TIMEOUT
        factory.setReadTimeout(agentReadTimeoutMs);
        this.restClient = RestClient.builder().baseUrl(agentBaseUrl).requestFactory(factory).build();
    }

    @Transactional
    public Map<String, Object> getToday(String mealType) {
        LocalDate today = LocalDate.now();
        return recommendationRepository.findByUserIdAndRecommendDateAndMealType(
                        ProfileService.DEFAULT_USER_ID, today, mealType)
                .map(this::readPayload)
                .orElseGet(() -> generate(mealType, false));
    }

    @Transactional
    public Map<String, Object> refresh(String mealType) {
        return generate(mealType, true);
    }

    private Map<String, Object> generate(String mealType, boolean refresh) {
        LocalDate today = LocalDate.now();
        UserProfile profile = profileService.getOrCreate();
        List<MealRecord> recentMeals = mealRepository
                .findByUserIdAndMealDateBetweenOrderByMealDateDescIdDesc(
                        ProfileService.DEFAULT_USER_ID, today.minusDays(7), today);
        Map<String, Object> request = new HashMap<>();
        request.put("profile", objectMapper.convertValue(profile, new TypeReference<>() {}));
        request.put("recent_meals", objectMapper.convertValue(recentMeals, new TypeReference<>() {}));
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
