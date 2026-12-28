import com.android.aapt.Resources;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import java.nio.charset.StandardCharsets;
public class VerifyBundle {
  static final String NS = "http://schemas.android.com/apk/res/android";
  static final String PREFIX = "expo.modules.updates.";
  static void check(boolean ok, String message) {
    if (!ok) throw new IllegalStateException(message);
  }
  static byte[] read(ZipFile z, String name) throws Exception {
    var entry=z.getEntry(name);
    check(entry != null, "Missing bundle entry: "+name);
    try(var in=z.getInputStream(entry)) { return in.readAllBytes(); }
  }
  static Resources.XmlAttribute attr(Resources.XmlElement el,String ns,String name) {
    return el.getAttributeList().stream().filter(a -> a.getNamespaceUri().equals(ns) && a.getName().equals(name)).findFirst().orElseThrow(() -> new IllegalStateException("Missing attribute: "+name));
  }
  static String literal(Resources.Item item) {
    if (item.hasStr()) return item.getStr().getValue();
    if (item.hasRawStr()) return item.getRawStr().getValue();
    if (item.hasPrim()) {
      var p=item.getPrim();
      switch(p.getOneofValueCase()) {
        case INT_DECIMAL_VALUE: return Integer.toString(p.getIntDecimalValue());
        case INT_HEXADECIMAL_VALUE: return Integer.toString(p.getIntHexadecimalValue());
        case BOOLEAN_VALUE: return Boolean.toString(p.getBooleanValue());
        default: break;
      }
    }
    throw new IllegalStateException("Unsupported nonliteral bundle value");
  }
  static String resource(Resources.ResourceTable table, Integer id, String name) {
    Set<String> values = new HashSet<>();
    int matches=0;
    for(var p: table.getPackageList()) for(var t:p.getTypeList()) for(var e:t.getEntryList()) {
      int rid=(p.getPackageId().getId()<<24)|(t.getTypeId().getId()<<16)|e.getEntryId().getId();
      if ((id!=null && rid==id) || (id==null && (t.getName()+"/"+e.getName()).equals(name))) {
        matches++;
        for(var c:e.getConfigValueList()) {
          check(c.getValue().hasItem(),"Nonliteral matched resource");
          values.add(literal(c.getValue().getItem()));
        }
      }
    }
    check(matches==1 && values.size()==1,"Missing or ambiguous resource value");
    return values.iterator().next();
  }
  static String value(Resources.XmlAttribute a,Resources.ResourceTable table) {
    if(a.hasCompiledItem()) {
      var item=a.getCompiledItem();
      if(item.hasRef()) {
        check(item.getRef().getId()!=0,"Missing resource reference ID");
        return resource(table,item.getRef().getId(),null);
      }
      if(item.getValueCase()!=Resources.Item.ValueCase.VALUE_NOT_SET) return literal(item);
    }
    String raw=a.getValue();
    if(raw.startsWith("@string/")) return resource(table,null,raw.substring(1));
    check(!raw.startsWith("@")&&!raw.isEmpty(),"Unsupported raw manifest attribute");
    return raw;
  }
  static List<Resources.XmlElement> children(Resources.XmlElement parent,String name) {
    return parent.getChildList().stream().filter(n -> n.hasElement() && n.getElement().getName().equals(name)).map(Resources.XmlNode::getElement).toList();
  }
  static String meta(Resources.XmlElement app,Resources.ResourceTable table,String name) {
    var list=children(app,"meta-data").stream().filter(m -> value(attr(m,NS,"name"),table).equals(PREFIX+name)).toList();
    check(list.size()==1,"Missing or duplicate Expo metadata: "+name);
    return value(attr(list.get(0),NS,"value"),table);
  }
  public static void main(String[] args) throws Exception {
    var root=Path.of(args[1]);
    try(var z=new ZipFile(args[0])) {
      var xml=Resources.XmlNode.parseFrom(read(z,"base/manifest/AndroidManifest.xml")).getElement();
      var table=Resources.ResourceTable.parseFrom(read(z,"base/resources.pb"));
      check(xml.getName().equals("manifest"),"Invalid Android manifest");
      check(value(attr(xml,"","package"),table).equals("com.flexamarket.app"),"Package mismatch");
      check(value(attr(xml,NS,"versionCode"),table).equals(args[2]),"Signed versionCode differs from EAS");
      check(value(attr(xml,NS,"versionName"),table).equals("1.0.1"),"Signed versionName mismatch");
      check(resource(table,null,"string/google_app_id").equals("1:349131066560:android:1e6c62287e11387fb3b125"),"Firebase app mismatch");
      var apps=children(xml,"application");
      check(apps.size()==1,"Invalid Android application manifest");
      var app=apps.get(0);
      check(meta(app,table,"EXPO_UPDATE_URL").equals("https://u.expo.dev/45ba4fe9-5e46-42cc-aea4-7a15d9b45f7e"),"Expo update URL mismatch");
      check(meta(app,table,"ENABLED").equals("true"),"Expo updates disabled");
      String runtime=meta(app,table,"EXPO_RUNTIME_VERSION").replaceFirst("^string:","");
      if(runtime.equals("file:fingerprint")) {
        runtime=new String(read(z,"base/assets/fingerprint"),StandardCharsets.UTF_8);
      }
      String expected=Files.readString(root.resolve("android-fingerprint.txt"));
      if (!runtime.equals(expected)) {
        System.err.println("Embedded runtime: "+(runtime.matches("[a-f0-9]{40}")?runtime:"(unexpected format)"));
        throw new IllegalStateException("Actual embedded Android runtime mismatch");
      }
      Files.writeString(root.resolve("verified-expo-headers.json"),meta(app,table,"UPDATES_CONFIGURATION_REQUEST_HEADERS_KEY"));
      System.out.println("Verified actual signed Android bundle runtime: "+runtime);
      System.out.println("Verified package, versionCode, versionName, Firebase app and Expo update URL.");
    }
  }
}