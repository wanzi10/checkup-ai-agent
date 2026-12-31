package local.checkup;

import java.util.*;
import java.util.regex.Pattern;

/** Presentation-only separation for synthetic validation fixtures, shared by REST and MCP. */
final class FixtureVisibility {
 private static final Pattern NAME = Pattern.compile("(?i)^(?:UI(?:机构|项目|套餐|规则|工单)|边界(?:机构[AB]?|套餐)|验收套餐)[a-z0-9]{8}$");
 // Evaluation users are deliberately ordinary readers, not fixture creators.
 private static final Pattern CREATOR = Pattern.compile("(?i)^(?:ui|trial|edgeA|edgeB)[a-z0-9]{8}$");
 private FixtureVisibility(){}
 static boolean fixtureName(Object value){return value!=null && NAME.matcher(String.valueOf(value)).matches();}
 static boolean fixtureUser(String user){return user!=null && CREATOR.matcher(user).matches();}
 static List<Map<String,Object>> displayRows(List<Map<String,Object>> rows,String owner,String... keys){
  if(fixtureUser(owner))return rows;
  return rows.stream().filter(row->Arrays.stream(keys).noneMatch(key->fixtureName(row.get(key)))).toList();
 }
 static List<Map<String,Object>> displayPacks(List<Map<String,Object>> rows,String owner){
  if(fixtureUser(owner))return rows;
  return displayRows(rows,owner,"name").stream().<Map<String,Object>>map(row->{
   var visible=new LinkedHashMap<String,Object>(row);
   // A non-fixture package can reference a synthetic item. Avoid leaking that nested row;
   // do not mutate the package or its booking relationships.
   if(row.get("items") instanceof List<?> items)visible.put("items",items.stream()
      .filter(item->!(item instanceof Map<?,?> entry) || !fixtureName(entry.get("name"))).toList());
   return visible;
  }).toList();
 }
}
