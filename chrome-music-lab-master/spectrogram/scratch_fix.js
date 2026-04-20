const fs = require('fs');
let content = fs.readFileSync('src/jade/index.jade', 'utf8');
content = content.replace(/span\.material-icons\(translate=" no\\\)/g, 'span.material-icons(translate="no")');
fs.writeFileSync('src/jade/index.jade', content);
