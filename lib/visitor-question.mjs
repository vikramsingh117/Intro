// Client- and server-safe matcher for visitor-session, device, IP, city, and visit-history questions.
const VISITOR_INFO_PATTERN = /\b(what (do you|can you|info|information|data)[\w\s]{0,20}(about|on) me|know about me|who am i|is this my first (visit|time)|first visit|visited (here )?before|how many (times|visits)|(what|which)[\w\s]{0,25}\b(ip( address)?|city|location|device|browser|system|os|platform|gpu|screen|viewport|time ?zone)\b[\w\s]{0,15}\bam i\b|my (ip( address)?|city|location|device|browser|system|os|platform|gpu|screen|viewport|time ?zone|network|connection|visit history))\b/i;

export function isVisitorInfoQuestion(prompt) {
  return typeof prompt === 'string' && VISITOR_INFO_PATTERN.test(prompt);
}
