CREATE TABLE IF NOT EXISTS checkup_slot (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, package_name VARCHAR(80) NOT NULL, visit_day DATE NOT NULL,
 start_time VARCHAR(5) NOT NULL, capacity INT NOT NULL, booked INT NOT NULL DEFAULT 0,
 UNIQUE(package_name,visit_day,start_time), CHECK(capacity >= booked AND booked >= 0)
);
CREATE TABLE IF NOT EXISTS reservation (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, slot_id BIGINT NOT NULL, owner_name VARCHAR(40) NOT NULL,
 active INT DEFAULT 1, FOREIGN KEY(slot_id) REFERENCES checkup_slot(id),
 UNIQUE(slot_id,owner_name,active)
);
