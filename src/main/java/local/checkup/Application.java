package local.checkup;
import java.time.LocalDate;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootApplication
public class Application {
 public static void main(String[] args){SpringApplication.run(Application.class,args);}
 @Bean CommandLineRunner seed(JdbcTemplate db,Clinic clinic){return args -> {
  clinic.seed();
  clinic.migrateSlots();
  long site=db.queryForObject("select min(id) from clinic_site",Long.class);
  for(int offset=1;offset<=3;offset++) for(String name: new String[]{"基础体检","入职体检"}){
   String day=LocalDate.now().plusDays(offset).toString();
   if(db.queryForObject("select count(*) from checkup_slot where site_id=? and package_name=? and visit_day=? and start_time='09:00'",Integer.class,site,name,day)==0)
    clinic.slot(new Clinic.Slot(name,site,day,"09:00",8));
  }
 };}
}
