package local.checkup;
import java.util.Map;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
@RestControllerAdvice
public class ApiErrors {
 @ExceptionHandler(Api.Access.class) ResponseEntity<?> access(Api.Access e){return ResponseEntity.status(e.forbidden?403:401).body(Map.of("message",e.forbidden?"权限不足":"请先登录"));}
 @ExceptionHandler({IllegalStateException.class,IllegalArgumentException.class}) ResponseEntity<?> invalid(RuntimeException e){return ResponseEntity.status(e instanceof IllegalStateException?409:400).body(Map.of("message",e.getMessage()));}
}

