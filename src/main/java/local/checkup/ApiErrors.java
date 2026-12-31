package local.checkup;
import java.util.Map;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.http.converter.HttpMessageNotReadableException;
@RestControllerAdvice
public class ApiErrors {
 @ExceptionHandler(Api.Access.class) ResponseEntity<?> access(Api.Access e){return ResponseEntity.status(e.forbidden?403:401).body(Map.of("message",e.forbidden?"权限不足":"请先登录"));}
 @ExceptionHandler(MethodArgumentTypeMismatchException.class) ResponseEntity<?> pathType(){return ResponseEntity.badRequest().body(Map.of("message","路径参数格式不正确"));}
 @ExceptionHandler(HttpMessageNotReadableException.class) ResponseEntity<?> bodyType(){return ResponseEntity.badRequest().body(Map.of("message","请求体格式不正确"));}
 @ExceptionHandler({IllegalStateException.class,IllegalArgumentException.class}) ResponseEntity<?> invalid(RuntimeException e){return ResponseEntity.status(e instanceof IllegalStateException?409:400).body(Map.of("message",e.getMessage()));}
}

