// Configuration and state
var PREVIEW_MODE = location.hostname !== 'fayww.github.io';
var FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCw2LvvJP4ySN7exYJ5tVCbN8fwcOA7KSM',
  authDomain: 'tools-61215.firebaseapp.com',
  databaseURL: 'https://tools-61215-default-rtdb.firebaseio.com',
  projectId: 'tools-61215',
  storageBucket: 'tools-61215.firebasestorage.app',
  messagingSenderId: '417996402549',
  appId: '1:417996402549:web:3246d8bef7a67be39fed3c'
};

var WORKOUT_TYPES = [
  '普拉提','慢跑','瑜伽','力量训练','HIIT','动感单车','游泳','拳击','舞蹈','爬山',
  '跳绳','划船机','椭圆机','战绳','杠铃操','太极','攀岩','羽毛球','网球','篮球'
];
var TYPE_COLORS = {
  '普拉提':'#d78597','慢跑':'#709ab3','瑜伽':'#9483b2','力量训练':'#c76863',
  'HIIT':'#d78452','动感单车':'#cda84e','游泳':'#55a8bd','拳击':'#a94f4c',
  '舞蹈':'#b778a5','爬山':'#66866d','跳绳':'#b99a32','划船机':'#4b9c91',
  '椭圆机':'#7f9fc5','战绳':'#ce7143','杠铃操':'#6971aa','太极':'#6b9b7c',
  '攀岩':'#9b704f','羽毛球':'#5a9c9b','网球':'#806ca4','篮球':'#bb794b'
};
var TYPE_LABELS = {
  '普拉提':'Pilates','慢跑':'Running','瑜伽':'Yoga','力量训练':'Strength',
  'HIIT':'HIIT','动感单车':'Spinning','游泳':'Swimming','拳击':'Boxing',
  '舞蹈':'Dance','爬山':'Hiking','跳绳':'Jump Rope','划船机':'Rowing',
  '椭圆机':'Elliptical','战绳':'Battle Ropes','杠铃操':'Barbell','太极':'Tai Chi',
  '攀岩':'Climbing','羽毛球':'Badminton','网球':'Tennis','篮球':'Basketball'
};

var db = null;
var currentUser = 'Fay';
var usersList = [];
var cachedData = [];
var userDbRef = null;
var editingIndex = -1;
var selectedDay = '';
var trendPeriod = 'week';
var trendChart = null;
var calCursor = new Date();
calCursor.setDate(1);

// DOM helpers and general utilities
function $(id){ return document.getElementById(id); }
function escH(value){
  var node = document.createElement('div');
  node.textContent = value == null ? '' : String(value);
  return node.innerHTML;
}
function typeColor(type){ return TYPE_COLORS[type] || '#667085'; }
function typeLabel(type){ return TYPE_LABELS[type] || type || 'Workout'; }
function normalizeType(value){
  var raw = String(value || '').trim();
  if(TYPE_LABELS[raw]) return raw;
  var matched = WORKOUT_TYPES.find(function(type){ return TYPE_LABELS[type].toLowerCase()===raw.toLowerCase(); });
  return matched || raw || WORKOUT_TYPES[0];
}
function pad2(n){ return String(n).padStart(2, '0'); }
function toDateString(date){ return date.getFullYear() + '-' + pad2(date.getMonth()+1) + '-' + pad2(date.getDate()); }
function parseDate(value){
  var p = String(value || '').split('-').map(Number);
  return new Date(p[0] || 0, (p[1] || 1)-1, p[2] || 1);
}
function startOfWeek(date){
  var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  var offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return d;
}
function addDays(date, amount){ var d = new Date(date); d.setDate(d.getDate()+amount); return d; }
function isSameMonth(a,b){ return a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth(); }
function getData(){ return cachedData.slice(); }
function sortData(data){ return data.sort(function(a,b){ return String(b.date).localeCompare(String(a.date)); }); }
function showToast(message){
  var toast = $('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(function(){ toast.classList.remove('show'); }, 2200);
}
function todayIso(){ return toDateString(new Date()); }

function seedPreviewData(){
  var now = new Date();
  var patterns = [
    [0,'普拉提','Stella'],[-2,'力量训练','Leo'],[-5,'普拉提','Stella'],[-8,'慢跑',''],
    [-12,'力量训练','Leo'],[-18,'瑜伽','Anna'],[-25,'普拉提','Stella'],[-34,'力量训练','Leo'],
    [-47,'普拉提','Stella'],[-61,'慢跑',''],[-76,'力量训练','Leo'],[-92,'普拉提','Stella'],
    [-112,'瑜伽','Anna'],[-143,'力量训练','Leo'],[-174,'普拉提','Stella'],[-205,'慢跑','']
  ];
  return patterns.map(function(item, index){
    var d = addDays(now, item[0]);
    return { date:toDateString(d), type:item[1], instructor:item[2], calories:180+index*13, avgHR:108+(index%5)*7, maxHR:142+(index%4)*8 };
  });
}

function previewKey(user){ return 'fitlog_preview_en_records_' + user; }
function loadPreviewRecords(user){
  var raw = localStorage.getItem(previewKey(user));
  if(raw){ try { return JSON.parse(raw); } catch(e){} }
  var seeded = user === 'Fay' ? seedPreviewData() : [];
  localStorage.setItem(previewKey(user), JSON.stringify(seeded));
  return seeded;
}

// Data layer
function initDataLayer(){
  if(!PREVIEW_MODE){
    firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.database();
  }
  loadUsers();
}

function loadUsers(){
  if(PREVIEW_MODE){
    try { usersList = JSON.parse(localStorage.getItem('fitlog_preview_users')) || ['Fay','Leo']; }
    catch(e){ usersList = ['Fay','Leo']; }
    if(!usersList.length) usersList = ['Fay'];
    currentUser = usersList.indexOf(currentUser) >= 0 ? currentUser : usersList[0];
    renderUserSelect();
    switchUser(currentUser);
    return;
  }
  db.ref('fitness_users').on('value', function(snapshot){
    var value = snapshot.val();
    usersList = value && Array.isArray(value) && value.length ? value : ['Fay','Leo'];
    if(!value) db.ref('fitness_users').set(usersList);
    if(usersList.indexOf(currentUser) < 0) currentUser = usersList[0];
    renderUserSelect();
  });
  switchUser(currentUser);
}

function renderUserSelect(){
  var select = $('user-select');
  select.innerHTML = usersList.map(function(user){
    return '<option value="' + escH(user) + '"' + (user===currentUser?' selected':'') + '>' + escH(user) + '</option>';
  }).join('');
  $('delete-user-btn').disabled = usersList.length <= 1;
}

function switchUser(username){
  currentUser = username;
  cachedData = [];
  renderUserSelect();
  if(PREVIEW_MODE){
    cachedData = sortData(loadPreviewRecords(username));
    render();
    return;
  }
  if(userDbRef) userDbRef.off();
  userDbRef = db.ref('fitness_records/' + username);
  userDbRef.on('value', function(snapshot){
    var value = snapshot.val();
    cachedData = sortData(value && Array.isArray(value) ? value : []);
    render();
  });
}

function saveData(data){
  cachedData = sortData(data.slice());
  if(PREVIEW_MODE){
    localStorage.setItem(previewKey(currentUser), JSON.stringify(cachedData));
    render();
    return Promise.resolve();
  }
  return userDbRef.set(cachedData);
}

function persistUsers(){
  if(PREVIEW_MODE){
    localStorage.setItem('fitlog_preview_users', JSON.stringify(usersList));
    return Promise.resolve();
  }
  return db.ref('fitness_users').set(usersList);
}

// Dashboard metrics
function render(){
  renderStats();
  renderTrend();
  renderCalendar();
  renderUserSelect();
  var now = new Date();
  $('hero-date').textContent = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric'}).format(now) + ' · ' + currentUser + "'s training log";
}

function renderStats(){
  var data = getData();
  var now = new Date();
  var weekStart = startOfWeek(now);
  var nextWeek = addDays(weekStart, 7);
  var week = 0, month = 0, year = 0;
  data.forEach(function(record){
    if(!record.date) return;
    var d = parseDate(record.date);
    if(d >= weekStart && d < nextWeek) week++;
    if(d.getFullYear()===now.getFullYear() && d.getMonth()===now.getMonth()) month++;
    if(d.getFullYear()===now.getFullYear()) year++;
  });
  animateNumber($('stat-week'), week);
  animateNumber($('stat-month'), month);
  animateNumber($('stat-year'), year);
}

function animateNumber(node, target){
  var start = Number(node.textContent) || 0;
  if(start === target){ node.textContent = target; return; }
  var started = performance.now();
  function tick(now){
    var progress = Math.min(1, (now-started)/320);
    node.textContent = Math.round(start + (target-start) * (1-Math.pow(1-progress,3)));
    if(progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// Stacked comparison chart
function getTrendBuckets(period){
  var now = new Date();
  var buckets = [];
  if(period === 'week'){
    var thisWeek = startOfWeek(now);
    for(var i=7; i>=0; i--){
      var start = addDays(thisWeek, -7*i);
      var end = addDays(start, 7);
      buckets.push({
        key: toDateString(start),
        label: (start.getMonth()+1) + '/' + start.getDate(),
        contains: function(s,e){ return function(d){ return d>=s && d<e; }; }(start,end)
      });
    }
  } else if(period === 'month'){
    for(var m=0; m<12; m++){
      buckets.push({
        key: now.getFullYear() + '-' + pad2(m+1), label: new Intl.DateTimeFormat('en-US',{month:'short'}).format(new Date(now.getFullYear(),m,1)),
        contains: function(year,month){ return function(d){ return d.getFullYear()===year && d.getMonth()===month; }; }(now.getFullYear(),m)
      });
    }
  } else {
    for(var y=now.getFullYear()-4; y<=now.getFullYear(); y++){
      buckets.push({
        key: String(y), label: String(y),
        contains: function(year){ return function(d){ return d.getFullYear()===year; }; }(y)
      });
    }
  }
  return buckets;
}

function renderTrend(){
  var data = getData().filter(function(r){ return r.date && r.type; });
  var buckets = getTrendBuckets(trendPeriod);
  var usedTypes = WORKOUT_TYPES.filter(function(type){
    return data.some(function(r){ return r.type === type && buckets.some(function(b){ return b.contains(parseDate(r.date)); }); });
  });
  var datasets = usedTypes.map(function(type){
    return {
      label: typeLabel(type),
      data: buckets.map(function(bucket){
        return data.filter(function(record){ return record.type===type && bucket.contains(parseDate(record.date)); }).length;
      }),
      backgroundColor: typeColor(type),
      borderColor: typeColor(type),
      borderWidth: 0,
      borderRadius: 4,
      borderSkipped: false,
      maxBarThickness: 48
    };
  });
  var hasData = datasets.some(function(set){ return set.data.some(function(n){ return n>0; }); });
  document.querySelector('.trend-chart-wrap').hidden = !hasData;
  $('trend-empty').hidden = hasData;
  if(trendChart){ trendChart.destroy(); trendChart = null; }
  if(!hasData) return;
  trendChart = new Chart($('trend-chart').getContext('2d'), {
    type: 'bar',
    data: { labels:buckets.map(function(b){ return b.label; }), datasets:datasets },
    options: {
      responsive:true,
      maintainAspectRatio:false,
      interaction:{ mode:'index', intersect:false },
      animation:{ duration:420 },
      plugins:{
        legend:{
          position:'bottom',
          align:'start',
          labels:{ usePointStyle:true, pointStyle:'rectRounded', boxWidth:9, boxHeight:9, padding:18, color:'#596174', font:{ family:'Noto Sans SC', size:10, weight:'600' } }
        },
        tooltip:{
          backgroundColor:'#111827', padding:12, cornerRadius:10,
          titleFont:{ family:'Noto Sans SC', size:12 }, bodyFont:{ family:'Noto Sans SC', size:11 },
          filter:function(item){ return item.raw > 0; },
          callbacks:{ footer:function(items){ return 'Total: ' + items.reduce(function(sum,item){ return sum + item.raw; },0) + ' workouts'; } }
        }
      },
      scales:{
        x:{ stacked:true, grid:{ display:false }, border:{ display:false }, ticks:{ color:'#7c8495', font:{ family:'DM Sans', size:10, weight:'600' } } },
        y:{ stacked:true, beginAtZero:true, grace:'15%', border:{ display:false }, grid:{ color:'rgba(17,24,39,.07)' }, ticks:{ precision:0, stepSize:1, color:'#8c93a1', font:{ family:'DM Sans', size:10 } } }
      }
    }
  });
}

// Calendar and day details
function renderCalendar(){
  var data = getData();
  var map = {};
  data.forEach(function(record, index){
    if(!record.date) return;
    if(!map[record.date]) map[record.date] = [];
    map[record.date].push({ record:record, index:index });
  });
  var year = calCursor.getFullYear();
  var month = calCursor.getMonth();
  var first = new Date(year, month, 1);
  $('cal-month').textContent = new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'}).format(first);
  var start = addDays(first, -first.getDay());
  var today = todayIso();
  var html = '';
  for(var i=0; i<42; i++){
    var day = addDays(start, i);
    var iso = toDateString(day);
    var records = map[iso] || [];
    var classes = ['calendar-day'];
    if(!isSameMonth(day, first)) classes.push('muted');
    if(iso === today) classes.push('today');
    if(records.length) classes.push('has-records');
    var tag = records.length ? 'button' : 'div';
    html += '<' + tag + ' class="' + classes.join(' ') + '"' + (records.length ? ' type="button" data-date="'+iso+'" aria-label="View '+records.length+' workouts on '+iso+'"' : '') + '>';
    html += '<span class="day-number">' + day.getDate() + '</span>';
    if(records.length){
      html += '<span class="day-count">' + records.length + '</span><span class="day-bars">';
      records.slice(0,4).forEach(function(item){ html += '<span class="day-bar" style="background:'+typeColor(item.record.type)+'"></span>'; });
      html += '</span>';
    }
    html += '</' + tag + '>';
  }
  $('calendar-grid').innerHTML = html;
  $('calendar-grid').querySelectorAll('[data-date]').forEach(function(button){
    button.addEventListener('click', function(){ openDayModal(button.dataset.date); });
  });

  var monthPrefix = year + '-' + pad2(month+1);
  var visibleTypes = WORKOUT_TYPES.filter(function(type){
    return data.some(function(record){ return record.type===type && String(record.date).slice(0,7)===monthPrefix; });
  });
  $('calendar-legend').innerHTML = visibleTypes.length ? visibleTypes.map(function(type){
    return '<span class="legend-item"><span class="legend-dot" style="background:'+typeColor(type)+'"></span>'+escH(typeLabel(type))+'</span>';
  }).join('') : '<span class="legend-item">No workouts this month</span>';
}

function openDayModal(date){
  selectedDay = date;
  var dateObj = parseDate(date);
  $('day-modal-title').textContent = new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric'}).format(dateObj) + ' · Daily details';
  renderDayDetails();
  openOverlay('day-modal');
}

function renderDayDetails(){
  var rows = getData().map(function(record,index){ return {record:record,index:index}; }).filter(function(item){ return item.record.date===selectedDay; });
  var list = $('day-detail-list');
  if(!rows.length){
    list.innerHTML = '<div class="empty-state">No workouts on this day</div>';
    return;
  }
  list.innerHTML = rows.map(function(item){
    var r = item.record;
    var meta = [];
    if(r.instructor) meta.push('Instructor: ' + escH(r.instructor));
    if(Number(r.calories)>0) meta.push(Number(r.calories) + ' kcal');
    if(Number(r.avgHR)>0) meta.push('Avg HR ' + Number(r.avgHR));
    if(Number(r.maxHR)>0) meta.push('Peak HR ' + Number(r.maxHR));
    if(!meta.length) meta.push('No additional data');
    return '<article class="day-detail">' +
      '<span class="detail-stripe" style="background:'+typeColor(r.type)+'"></span>' +
      '<div><h3>'+escH(typeLabel(r.type))+'</h3><p>'+meta.join(' · ')+'</p></div>' +
      '<div class="detail-actions"><button type="button" data-edit="'+item.index+'">Edit</button><button class="delete" type="button" data-delete="'+item.index+'">Delete</button></div>' +
      '</article>';
  }).join('');
  list.querySelectorAll('[data-edit]').forEach(function(button){
    button.addEventListener('click', function(){ closeOverlay('day-modal'); openRecordModal(Number(button.dataset.edit)); });
  });
  list.querySelectorAll('[data-delete]').forEach(function(button){
    button.addEventListener('click', function(){ requestDeleteRecord(Number(button.dataset.delete), true); });
  });
}

// Members and confirmation flow
var pendingConfirmation = null;
function openConfirm(title, message, onConfirm){
  $('confirm-title').textContent = title;
  $('confirm-message').textContent = message;
  pendingConfirmation = onConfirm;
  openOverlay('confirm-modal');
}
function closeConfirm(){ pendingConfirmation = null; closeOverlay('confirm-modal'); }

function addUser(){
  var name = window.prompt('Enter a new member name:');
  if(!name || !name.trim()) return;
  name = name.trim();
  if(/[.#$\[\]\/]/.test(name)){ showToast('Names cannot contain . # $ [ ] /'); return; }
  if(usersList.indexOf(name)>=0){ showToast('This member already exists'); return; }
  usersList.push(name);
  persistUsers().then(function(){
    currentUser = name;
    renderUserSelect();
    switchUser(name);
    showToast(name + ' has been added');
  }).catch(function(){ showToast('Could not add member. Please try again.'); });
}

function requestDeleteUser(){
  if(usersList.length <= 1){ showToast('At least one member must remain'); return; }
  var deleting = currentUser;
  openConfirm(
    'Delete ' + deleting + '?',
    "All of this member's workout records will be permanently deleted. This cannot be undone.",
    function(){
      var remaining = usersList.filter(function(user){ return user!==deleting; });
      var next = remaining[0];
      if(userDbRef) userDbRef.off();
      usersList = remaining;
      currentUser = next;
      if(PREVIEW_MODE){
        localStorage.removeItem(previewKey(deleting));
        return persistUsers().then(function(){ switchUser(next); showToast('Member deleted'); });
      }
      return db.ref('fitness_records/' + deleting).remove()
        .then(persistUsers)
        .then(function(){ switchUser(next); showToast('Member deleted'); });
    }
  );
}

// Record form and CRUD
function populateTypeSelect(){
  $('f-type').innerHTML = WORKOUT_TYPES.map(function(type){ return '<option value="'+escH(type)+'">'+escH(typeLabel(type))+'</option>'; }).join('');
}

function openRecordModal(index, presetDate){
  editingIndex = typeof index === 'number' ? index : -1;
  $('record-modal-title').textContent = editingIndex >= 0 ? 'Edit workout' : 'Log a workout';
  var record = editingIndex >= 0 ? getData()[editingIndex] : null;
  $('f-date').value = record ? record.date : (presetDate || todayIso());
  $('f-type').value = record ? record.type : WORKOUT_TYPES[0];
  $('f-instructor').value = record ? (record.instructor || '') : '';
  $('f-cal').value = record && record.calories ? record.calories : '';
  $('f-avghr').value = record && record.avgHR ? record.avgHR : '';
  $('f-maxhr').value = record && record.maxHR ? record.maxHR : '';
  openOverlay('record-modal');
  setTimeout(function(){ $('f-date').focus(); }, 80);
}

function saveRecord(){
  var date = $('f-date').value;
  var type = $('f-type').value;
  if(!date || !type){ showToast('Please select a date and workout type'); return; }
  var record = {
    date:date,
    type:type,
    instructor:$('f-instructor').value.trim(),
    calories:parseInt($('f-cal').value,10) || 0,
    avgHR:parseInt($('f-avghr').value,10) || 0,
    maxHR:parseInt($('f-maxhr').value,10) || 0
  };
  var wasEditing = editingIndex >= 0;
  var data = getData();
  if(editingIndex >= 0) data[editingIndex] = record;
  else data.push(record);
  saveData(data).then(function(){
    closeOverlay('record-modal');
    showToast(wasEditing ? 'Workout updated' : 'Workout logged');
    editingIndex = -1;
  }).catch(function(){ showToast('Could not save. Please try again.'); });
}

function requestDeleteRecord(index, keepDayOpen){
  var record = getData()[index];
  if(!record) return;
  openConfirm(
    'Delete this workout?',
    record.date + ' · ' + typeLabel(record.type) + '. This cannot be undone.',
    function(){
      var data = getData();
      data.splice(index,1);
      return saveData(data).then(function(){
        if(keepDayOpen) renderDayDetails();
        showToast('Workout deleted');
      });
    }
  );
}

function openOverlay(id){
  var overlay = $(id);
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeOverlay(id){
  $(id).hidden = true;
  if(!document.querySelector('.modal-overlay:not([hidden])')) document.body.style.overflow = '';
  if(id==='record-modal') editingIndex = -1;
}

// Excel import and export
function importExcel(event){
  var file = event.target.files[0];
  if(!file) return;
  var reader = new FileReader();
  reader.onload = function(e){
    try {
      var workbook = XLSX.read(e.target.result, {type:'array'});
      var sheet = workbook.Sheets[workbook.SheetNames[0]];
      var rows = XLSX.utils.sheet_to_json(sheet, {header:1});
      if(rows.length < 2) throw new Error('The file is empty');
      var mapping = {
        'date':'date','workout type':'type','type':'type','instructor':'instructor','calories':'calories',
        'average heart rate':'avgHR','avg hr':'avgHR','peak heart rate':'maxHR','max hr':'maxHR',
        '日期':'date','类型':'type','教练':'instructor','卡路里':'calories','平均心率':'avgHR','最高心率':'maxHR'
      };
      var columns = {};
      rows[0].forEach(function(label,index){ var key=mapping[String(label).trim().toLowerCase()]; if(key) columns[key]=index; });
      var imported = [];
      rows.slice(1).forEach(function(row){
        if(!row || !row.length) return;
        var rawDate = columns.date!==undefined ? row[columns.date] : '';
        if(typeof rawDate === 'number'){
          var parsed = XLSX.SSF.parse_date_code(rawDate);
          rawDate = parsed.y + '-' + pad2(parsed.m) + '-' + pad2(parsed.d);
        }
        if(!rawDate) return;
        imported.push({
          date:String(rawDate).slice(0,10),
          type:normalizeType(columns.type!==undefined ? row[columns.type] : WORKOUT_TYPES[0]),
          instructor:columns.instructor!==undefined ? String(row[columns.instructor] || '') : '',
          calories:columns.calories!==undefined ? parseInt(row[columns.calories],10)||0 : 0,
          avgHR:columns.avgHR!==undefined ? parseInt(row[columns.avgHR],10)||0 : 0,
          maxHR:columns.maxHR!==undefined ? parseInt(row[columns.maxHR],10)||0 : 0
        });
      });
      if(!imported.length) throw new Error('No valid workouts were found');
      saveData(getData().concat(imported)).then(function(){ showToast(imported.length + ' workouts imported'); });
    } catch(error){
      showToast('Import failed: ' + error.message);
    }
    event.target.value = '';
  };
  reader.readAsArrayBuffer(file);
}

function exportExcel(){
  var data = getData();
  if(!data.length){ showToast('This member has no workout data'); return; }
  var rows = [['Date','Workout Type','Instructor','Calories','Average Heart Rate','Peak Heart Rate']];
  data.forEach(function(r){ rows.push([r.date,typeLabel(r.type),r.instructor||'',r.calories||0,r.avgHR||0,r.maxHR||0]); });
  var sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [{wch:13},{wch:12},{wch:12},{wch:10},{wch:12},{wch:12}];
  var workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,sheet,'Fitness');
  XLSX.writeFile(workbook,'Fitness_Log_'+currentUser+'_'+todayIso()+'.xlsx');
}

// Event wiring
function bindEvents(){
  $('user-select').addEventListener('change', function(e){ switchUser(e.target.value); });
  $('add-user-btn').addEventListener('click', addUser);
  $('delete-user-btn').addEventListener('click', requestDeleteUser);
  $('add-record-top').addEventListener('click', function(){ openRecordModal(); });
  $('fab-btn').addEventListener('click', function(){ openRecordModal(); });
  $('save-record-btn').addEventListener('click', saveRecord);
  $('add-for-day-btn').addEventListener('click', function(){ var day=selectedDay; closeOverlay('day-modal'); openRecordModal(undefined,day); });

  $('trend-period').querySelectorAll('button').forEach(function(button){
    button.addEventListener('click', function(){
      trendPeriod = button.dataset.period;
      $('trend-period').querySelectorAll('button').forEach(function(item){ item.classList.toggle('active',item===button); });
      renderTrend();
    });
  });
  $('cal-prev').addEventListener('click', function(){ calCursor.setMonth(calCursor.getMonth()-1); renderCalendar(); });
  $('cal-next').addEventListener('click', function(){ calCursor.setMonth(calCursor.getMonth()+1); renderCalendar(); });
  $('cal-today').addEventListener('click', function(){ calCursor=new Date(); calCursor.setDate(1); renderCalendar(); });

  $('import-btn').addEventListener('click', function(){ $('file-input').click(); });
  $('file-input').addEventListener('change', importExcel);
  $('export-btn').addEventListener('click', exportExcel);

  document.querySelectorAll('[data-close]').forEach(function(button){
    button.addEventListener('click', function(){ closeOverlay(button.dataset.close); });
  });
  document.querySelectorAll('.modal-overlay').forEach(function(overlay){
    overlay.addEventListener('click', function(event){
      if(event.target===overlay && overlay.id!=='confirm-modal') closeOverlay(overlay.id);
    });
  });
  $('confirm-cancel').addEventListener('click', closeConfirm);
  $('confirm-ok').addEventListener('click', function(){
    if(!pendingConfirmation) return;
    var action = pendingConfirmation;
    var button = $('confirm-ok');
    button.disabled = true;
    Promise.resolve().then(action).then(function(){
      closeConfirm();
    }).catch(function(){
      closeConfirm();
      showToast('Something went wrong. Please try again.');
    }).finally(function(){ button.disabled = false; });
  });
  document.addEventListener('keydown', function(event){
    if(event.key!=='Escape') return;
    if(!$('confirm-modal').hidden) closeConfirm();
    else if(!$('record-modal').hidden) closeOverlay('record-modal');
    else if(!$('day-modal').hidden) closeOverlay('day-modal');
  });
}

function init(){
  populateTypeSelect();
  bindEvents();
  Chart.defaults.font.family = 'Noto Sans SC';
  Chart.defaults.color = '#596174';
  initDataLayer();
}

init();
