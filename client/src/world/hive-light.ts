// Kovan içi ortam ışığı: mumdan süzülen kehribar ışıma ve girişten gelen gündüz.
export const HIVE_SKY = `uniform vec4 uHiveSky;/* rgb giriş ışığı, a sıcaklık */
vec3 sky(vec3 d){vec3 c=mix(vec3(.030,.014,.005),vec3(.17,.088,.030),smoothstep(-.7,.6,d.y));c+=vec3(.42,.20,.055)*(.35+.65*uHiveSky.a)*pow(max(1.-abs(d.y),0.),3.)*.35;
 float k=max(dot(d,normalize(vec3(0.,-.25,1.))),0.);c+=uHiveSky.rgb*(smoothstep(.86,.98,k)*5.+pow(k,5.)*.45);
 float q=max(dot(d,normalize(vec3(.35,.86,.2))),0.);c+=vec3(1.,.62,.26)*smoothstep(.90,.97,q)*2.3;float r=max(dot(d,normalize(vec3(-.8,.35,-.4))),0.);c+=vec3(1.,.5,.16)*smoothstep(.93,.98,r)*1.6;
 c*=.8+.4*smoothstep(-.3,.6,sin(d.x*9.)*sin(d.z*8.+1.)*sin(d.y*7.));return c;}`;
