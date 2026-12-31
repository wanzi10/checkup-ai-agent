FROM eclipse-temurin:17-jre
WORKDIR /app
COPY target/checkup-center-2.0.0.jar /app/service.jar
USER 10001
ENTRYPOINT ["java","-jar","/app/service.jar"]

