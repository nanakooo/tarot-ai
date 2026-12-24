package com.shike.meal;

import org.springframework.data.jpa.repository.JpaRepository;

/** JpaRepository 已提供增删改查。两个泛型依次表示实体类型和主键类型。 */
public interface UserProfileRepository extends JpaRepository<UserProfile, Long> {
}
